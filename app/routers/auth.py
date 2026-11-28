"""Sign in with Google, for the gate in app/auth.py.

The OAuth authorization-code flow with OpenID Connect, done by hand because
it is three small steps and the alternative is a dependency: send the
visitor to Google with a random `state`, take the `code` Google sends back,
and trade it server-to-server for an ID token that names their address.

The ID token's signature is not checked. It is read straight off Google's
token endpoint over TLS, which is what vouches for it, and OpenID Connect
Core 3.1.3.7 allows exactly that in place of verifying the signature. Its
claims are checked, because TLS says who sent the token and not who it is
about or for.

With the gate off (app/auth.py) these routes answer 404, as they did before
they existed.
"""

import hmac
import json
import logging
import secrets
import time
from typing import Annotated, Optional
from urllib.parse import urlencode

import requests
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth

log = logging.getLogger("uvicorn.error")

router = APIRouter(prefix="/auth", include_in_schema=False)

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
ISSUERS = ("https://accounts.google.com", "accounts.google.com")
STATE_SECONDS = 600
TOKEN_TIMEOUT = 10

SIGN_IN = '<a href="/auth/login">Sign in</a>'
# switch=1 asks Google to show its account chooser. Without it Google would
# hand back the same signed-in account without asking, and the link would
# only ever repeat the refusal.
SWITCH = '<a href="/auth/login?switch=1">Try another account</a>'


def gate() -> auth.Config:
    config = auth.CONFIG
    if config is None:
        raise HTTPException(status_code=404)
    return config


Gate = Annotated[auth.Config, Depends(gate)]


def page(status: int, message: str, link: str = "") -> HTMLResponse:
    """A plain page from fixed text only: nothing a visitor sent is ever
    written into it. no-store, so no cache replays a sign-in step."""
    html = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
            "<meta name=robots content=noindex><title>NYCEats</title>"
            "<body style='font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:20vh auto;padding:0 1rem'>"
            f"<p>{message}</p><p>{link}</p>")
    return HTMLResponse(html, status_code=status, headers=auth.NO_STORE)


def finish(response, clear_state: bool = True):
    """The state is for one attempt, so it goes whether that attempt worked."""
    if clear_state:
        response.delete_cookie(auth.STATE_COOKIE, **auth.cookie_attrs())
    return response


def id_token_claims(token) -> Optional[dict]:
    """The claims of a JWT, read without checking its signature (see the
    module docstring for why that is sound here and nowhere else)."""
    try:
        header, payload, signature = token.split(".")
        claims = json.loads(auth._unb64(payload))
    except (AttributeError, ValueError):
        return None
    return claims if isinstance(claims, dict) else None


def exchange(config: auth.Config, code: str) -> Optional[dict]:
    """Trade the code for the ID token's claims, or None if Google would not.

    The reason goes to the log and not the visitor. Google's error body is
    logged because it says what is wrong (a redirect URI that does not match
    PUBLIC_URL, most often) and never contains the client secret.
    """
    try:
        r = requests.post(TOKEN_URL, timeout=TOKEN_TIMEOUT, data={
            "grant_type": "authorization_code", "code": code,
            "client_id": config.client_id, "client_secret": config.client_secret,
            "redirect_uri": config.redirect_uri})
    except requests.RequestException as e:
        log.error("sign-in: could not reach Google's token endpoint: %s", type(e).__name__)
        return None
    if r.status_code != 200:
        log.error("sign-in: Google refused the code: %s %s", r.status_code, r.text[:300])
        return None
    try:
        token = r.json().get("id_token")
    except (ValueError, AttributeError):
        token = None
    claims = id_token_claims(token)
    if claims is None:
        log.error("sign-in: Google's answer carried no readable id_token")
    return claims


def token_is_ours(config: auth.Config, claims: dict) -> bool:
    """Is this token from Google, for this site, and still current?

    `aud` is what stops a token Google issued to some other site's client
    from being replayed here.
    """
    expires = claims.get("exp")
    return (claims.get("aud") == config.client_id
            and claims.get("iss") in ISSUERS
            and isinstance(expires, (int, float)) and not isinstance(expires, bool)
            and expires > time.time())


@router.get("/login")
def login(config: Gate, next_path: Annotated[Optional[str], Query(alias="next")] = None,
          switch: bool = False):
    """Send the visitor to Google, remembering where they were going.

    The redirect URI is built from PUBLIC_URL and never from the request:
    behind Railway's edge the app sees plain http and a Host header the
    client chose, and Google must be told the one address registered with it.
    """
    state = secrets.token_urlsafe(32)
    params = {"response_type": "code", "scope": "openid email", "client_id": config.client_id,
              "redirect_uri": config.redirect_uri, "state": state}
    if switch:
        params["prompt"] = "select_account"
    response = RedirectResponse(AUTHORIZE_URL + "?" + urlencode(params), status_code=302,
                                headers=auth.NO_STORE)
    # The state comes back in Google's redirect and must match this cookie,
    # which only the browser that started here holds: that is what stops a
    # sign-in someone else began from being finished in this browser.
    remembered = auth._b64(json.dumps({"state": state, "next": auth.safe_next(next_path)}).encode("utf-8"))
    response.set_cookie(auth.STATE_COOKIE, remembered, max_age=STATE_SECONDS, **auth.cookie_attrs())
    return response


def remembered_state(request: Request):
    """The (state, next) the login step left in its cookie, or (None, "/")."""
    try:
        data = json.loads(auth._unb64(request.cookies.get(auth.STATE_COOKIE) or ""))
        state, target = data["state"], data["next"]
    except (ValueError, KeyError, TypeError):
        return None, "/"
    if not isinstance(state, str) or not state or not isinstance(target, str):
        return None, "/"
    # Checked again on the way out: the cookie is not signed, and a path
    # that was safe to store is only safe to follow if it still is.
    return state, auth.safe_next(target)


@router.get("/callback")
def callback(request: Request, config: Gate, code: Optional[str] = None,
             state: Optional[str] = None, error: Optional[str] = None):
    """Where Google sends the visitor back, with a code or a refusal."""
    expected, target = remembered_state(request)
    if error:
        # They pressed Cancel at Google, or Google refused the request.
        return finish(page(400, "Sign-in was not completed.", SIGN_IN))
    if (not state or not expected
            or not hmac.compare_digest(state.encode("utf-8"), expected.encode("utf-8"))):
        return finish(page(400, "This sign-in link has expired or was not started in this browser.",
                           SIGN_IN))
    if not code:
        return finish(page(400, "Sign-in was not completed.", SIGN_IN))

    claims = exchange(config, code)
    if claims is None or not token_is_ours(config, claims):
        if claims is not None:
            log.error("sign-in: id_token failed its checks (aud, iss or exp)")
        return finish(page(502, "Google sign-in did not work just now.", SIGN_IN))

    email = claims.get("email")
    email = email.lower() if isinstance(email, str) else None
    # Unverified means Google has not confirmed the person owns the address,
    # so it proves nothing about being the one on the list.
    if claims.get("email_verified") not in (True, "true") or not auth.allowed(config, email):
        log.warning("sign-in: refused %s", email or "a token with no email")
        # A page with a link, not a redirect to /auth/login: Google would
        # answer with the same account at once and the browser would loop.
        return finish(page(403, "This Google account is not allowed to open this site.", SWITCH))

    response = RedirectResponse(target, status_code=302, headers=auth.NO_STORE)
    response.set_cookie(auth.SESSION_COOKIE, auth.sign_session(config, email),
                        max_age=config.session_seconds, **auth.cookie_attrs())
    log.info("sign-in: %s", email)
    return finish(response)


@router.get("/logout")
def logout(config: Gate):
    """Forget the session, and say so on a page of its own. Redirecting to
    the site would bounce off the gate to Google, which would sign the same
    account straight back in."""
    response = page(200, "You are signed out.", SIGN_IN)
    response.delete_cookie(auth.SESSION_COOKIE, **auth.cookie_attrs())
    return response
