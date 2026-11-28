"""The sign-in gate: closed to everyone but the allow-list when configured,
and not there at all when it is not. No database and no network: these put
the gate and the sign-in routes around a bare app, and Google's token
endpoint is a patched `requests.post`."""

import asyncio
import base64
import json
import os
import subprocess
import sys
import time
import unittest
from unittest import mock
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from fakes import ROOT  # (puts the repo root on sys.path)
from app import auth, main
from app.routers import admin
from app.routers import auth as auth_routes

ENV = {
    "GOOGLE_CLIENT_ID": "client-id.apps.googleusercontent.com",
    "GOOGLE_CLIENT_SECRET": "client-secret",
    "ALLOWED_EMAILS": " Owner@Example.com, friend@example.com ,",
    "SESSION_SECRET": "s" * 32,
    "PUBLIC_URL": "https://eats.example/",
}
CONFIG = auth.load(ENV)


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def id_token(**changes):
    """An ID token as Google's token endpoint returns one, with a signature
    nothing checks (app/routers/auth.py says why)."""
    claims = {"iss": "https://accounts.google.com", "aud": CONFIG.client_id,
              "exp": time.time() + 3600, "email": "Owner@example.com", "email_verified": True}
    claims.update(changes)
    return ".".join([b64(b'{"alg":"RS256"}'), b64(json.dumps(claims).encode()), "sig"])


class Answer:
    """What requests.post returns, as far as the callback reads it."""

    def __init__(self, body, status=200):
        self.status_code, self.body, self.text = status, body, json.dumps(body)

    def json(self):
        return self.body


def gated_app():
    app = FastAPI()
    app.add_middleware(auth.SignInGate)
    app.include_router(auth_routes.router)

    @app.get("/api/ping")
    def ping():
        return {"ok": True}

    @app.get("/api/names")
    def names():
        return JSONResponse([], headers={"Cache-Control": "public, max-age=300"})

    @app.get("/healthz")
    def healthz():
        return {"status": "ok"}

    @app.get("/{path:path}")
    def page(path: str):
        return {"page": path}

    return app


class Gated(unittest.TestCase):
    """The gate on. https, because the cookies are Secure and the client,
    like a browser, would not send them back over http."""

    def setUp(self):
        self._config = mock.patch.object(auth, "CONFIG", CONFIG)
        self._config.start()
        self.addCleanup(self._config.stop)
        self.client = TestClient(gated_app(), base_url="https://eats.example", follow_redirects=False)

    def start(self, next_path=None):
        """Begin a sign-in; the state Google would send back."""
        r = self.client.get("/auth/login", params={"next": next_path} if next_path else None)
        self.assertEqual(r.status_code, 302)
        return parse_qs(urlsplit(r.headers["location"]).query)["state"][0]

    def finish(self, state, token=None, **google):
        answer = Answer(google or {"id_token": token or id_token()})
        with mock.patch.object(auth_routes.requests, "post", return_value=answer) as post:
            r = self.client.get("/auth/callback", params={"code": "the-code", "state": state})
        return r, post

    def sign_in(self, next_path=None, token=None):
        return self.finish(self.start(next_path), token)[0]

    def signed_in(self):
        return auth.SESSION_COOKIE in self.client.cookies

    def refused(self, r, status):
        self.assertEqual(r.status_code, status)
        self.assertFalse(self.signed_in())
        self.assertEqual(self.client.get("/api/ping").status_code, 401)

    # -- the gate itself

    def test_a_page_request_is_sent_to_sign_in_and_remembers_where_it_was_going(self):
        r = self.client.get("/place/katz?subreddit=FoodNYC&x=a%20b")
        self.assertEqual(r.status_code, 302)
        self.assertEqual(r.headers["location"],
                         "/auth/login?next=%2Fplace%2Fkatz%3Fsubreddit%3DFoodNYC%26x%3Da%2520b")
        self.assertEqual(r.headers["cache-control"], "no-store")
        self.assertEqual(self.client.get("/").headers["location"], "/auth/login?next=%2F")
        self.assertEqual(self.client.get("/docs").status_code, 302)

    def test_an_api_request_is_told_to_sign_in_rather_than_redirected(self):
        for path in ("/api/ping", "/api/nope", "/openapi.json"):
            r = self.client.get(path)
            self.assertEqual(r.status_code, 401, path)
            self.assertEqual(r.json(), {"error": "sign in", "login": "/auth/login"})
            self.assertEqual(r.headers["cache-control"], "no-store")
        self.assertEqual(self.client.post("/api/ping").status_code, 401)

    def test_the_health_check_and_the_sign_in_routes_are_open(self):
        self.assertEqual(self.client.get("/healthz").json(), {"status": "ok"})
        self.assertEqual(self.client.get("/auth/login").status_code, 302)
        self.assertEqual(self.client.get("/auth/logout").status_code, 200)
        # Only those: a path that merely starts the same way is gated.
        self.assertEqual(self.client.get("/healthz/x").status_code, 302)
        self.assertEqual(self.client.get("/authx").status_code, 302)

    def test_a_request_that_looks_like_another_site_is_not_remembered(self):
        # A client library will not send this path, so the gate is called as
        # the server would call it.
        sent = []

        async def send(message):
            sent.append(message)

        async def call(raw):
            scope = {"type": "http", "method": "GET", "path": raw.decode(), "raw_path": raw,
                     "query_string": b"", "headers": []}
            await auth.SignInGate(None)(scope, None, send)

        for raw in (b"//evil.com/x", b"/\\evil.com"):
            sent.clear()
            asyncio.run(call(raw))
            self.assertEqual(sent[0]["status"], 302)
            self.assertIn((b"location", b"/auth/login?next=%2F"), sent[0]["headers"])

    def test_the_admin_token_passes_without_a_session(self):
        with mock.patch.object(admin, "ADMIN_TOKEN", "s3cret"):
            good = self.client.get("/api/ping", headers={"X-Admin-Token": "s3cret"})
            self.assertEqual(good.json(), {"ok": True})
            # A guess that is not ASCII is wrong, not a crash.
            for bad in ("s3cre", "", "s3cret2", "s3cr\u00e9t"):
                r = self.client.get("/api/ping", headers={"X-Admin-Token": bad.encode()})
                self.assertEqual(r.status_code, 401, bad)
        # No token configured: none is right, the empty one included.
        with mock.patch.object(admin, "ADMIN_TOKEN", None):
            self.assertEqual(self.client.get("/api/ping", headers={"X-Admin-Token": ""}).status_code, 401)
        with mock.patch.object(admin, "ADMIN_TOKEN", ""):
            self.assertEqual(self.client.get("/api/ping", headers={"X-Admin-Token": ""}).status_code, 401)

    # -- signing in

    def test_login_sends_the_visitor_to_google_with_the_configured_redirect(self):
        # A Host the client chose must not reach Google as the redirect.
        r = self.client.get("/auth/login", headers={"Host": "evil.example"})
        url = urlsplit(r.headers["location"])
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        self.assertEqual(url.scheme + "://" + url.netloc + url.path, auth_routes.AUTHORIZE_URL)
        self.assertEqual(q["redirect_uri"], "https://eats.example/auth/callback")
        self.assertEqual((q["response_type"], q["scope"], q["client_id"]),
                         ("code", "openid email", CONFIG.client_id))
        self.assertGreaterEqual(len(q["state"]), 32)
        self.assertNotIn("prompt", q)
        cookie = r.headers["set-cookie"].lower()
        for attr in ("httponly", "secure", "samesite=lax", "max-age=600", "path=/"):
            self.assertIn(attr, cookie)
        self.assertNotEqual(self.start(), self.start())
        again = self.client.get("/auth/login?switch=1").headers["location"]
        self.assertEqual(parse_qs(urlsplit(again).query)["prompt"], ["select_account"])

    def test_a_good_sign_in_sets_the_session_and_lands_where_it_was_going(self):
        state = self.start("/place/katz?subreddit=FoodNYC")
        r, post = self.finish(state)
        self.assertEqual(r.status_code, 302)
        self.assertEqual(r.headers["location"], "/place/katz?subreddit=FoodNYC")
        (url,), sent = post.call_args.args, post.call_args.kwargs
        self.assertEqual(url, auth_routes.TOKEN_URL)
        self.assertTrue(sent["timeout"])
        self.assertEqual(sent["data"], {
            "grant_type": "authorization_code", "code": "the-code", "client_id": CONFIG.client_id,
            "client_secret": "client-secret", "redirect_uri": "https://eats.example/auth/callback"})
        cookies = [c.lower() for c in r.headers.get_list("set-cookie")]
        session = next(c for c in cookies if c.startswith(auth.SESSION_COOKIE.lower()))
        for attr in ("httponly", "secure", "samesite=lax", "path=/", f"max-age={7 * 86400}"):
            self.assertIn(attr, session)
        # The state is spent, and the site opens.
        self.assertNotIn(auth.STATE_COOKIE, self.client.cookies)
        self.assertEqual(self.client.get("/api/ping").json(), {"ok": True})
        self.assertEqual(self.client.get("/anything").json(), {"page": "anything"})
        # The address was matched without case and is kept lowered.
        self.assertEqual(auth.read_session(CONFIG, self.client.cookies[auth.SESSION_COOKIE]),
                         "owner@example.com")

    def test_a_gated_answer_is_never_marked_for_shared_caches(self):
        self.sign_in()
        self.assertEqual(self.client.get("/api/names").headers["cache-control"], "private, max-age=300")
        self.assertEqual(self.client.get("/api/ping").headers["cache-control"], "private")

    def test_a_state_that_does_not_match_is_refused(self):
        self.start()
        with mock.patch.object(auth_routes.requests, "post") as post:
            for params in ({"code": "c", "state": "not-the-state"}, {"code": "c"}):
                self.start()
                r = self.client.get("/auth/callback", params=params)
                self.assertEqual(r.status_code, 400, params)
            # A callback in a browser that never started a sign-in.
            state = self.start()
            self.client.cookies.clear()
            self.assertEqual(self.client.get("/auth/callback",
                                             params={"code": "c", "state": state}).status_code, 400)
            post.assert_not_called()
        self.assertFalse(self.signed_in())

    def test_a_state_is_good_for_one_attempt(self):
        state = self.start()
        self.assertEqual(self.finish(state)[0].status_code, 302)
        self.client.cookies.clear()
        self.assertEqual(self.finish(state)[0].status_code, 400)

    def test_a_token_that_is_not_ours_is_refused(self):
        for changes in ({"aud": "someone-elses-client"}, {"aud": [CONFIG.client_id, "other"]},
                        {"iss": "https://accounts.evil.example"}, {"exp": time.time() - 1},
                        {"exp": "tomorrow"}):
            r = self.sign_in(token=id_token(**changes))
            self.refused(r, 502)

    def test_an_address_google_has_not_verified_is_refused(self):
        for changes in ({"email_verified": False}, {"email_verified": "false"}, {"email_verified": None}):
            self.refused(self.sign_in(token=id_token(**changes)), 403)

    def test_an_address_off_the_list_gets_a_page_and_not_a_loop(self):
        for email in ("stranger@example.com", "owner@example.com.evil.example", None, 7):
            r = self.sign_in(token=id_token(email=email))
            self.refused(r, 403)
            self.assertNotIn("location", r.headers)
            self.assertIn("not allowed", r.text)
            self.assertIn('href="/auth/login?switch=1"', r.text)
            self.assertNotIn(auth.STATE_COOKIE, self.client.cookies)

    def test_google_failing_is_a_plain_page(self):
        state = self.start()
        self.refused(self.finish(state, error="invalid_grant")[0], 502)
        with mock.patch.object(auth_routes.requests, "post", return_value=Answer({"error": "x"}, 400)):
            r = self.client.get("/auth/callback", params={"code": "c", "state": self.start()})
        self.refused(r, 502)
        with mock.patch.object(auth_routes.requests, "post",
                               side_effect=auth_routes.requests.ConnectionError("down")):
            r = self.client.get("/auth/callback", params={"code": "c", "state": self.start()})
        self.refused(r, 502)
        self.refused(self.sign_in(token="not.a-token"), 502)

    def test_declining_at_google_is_a_plain_page(self):
        state = self.start()
        with mock.patch.object(auth_routes.requests, "post") as post:
            r = self.client.get("/auth/callback",
                                params={"error": "<script>access_denied</script>", "state": state})
            post.assert_not_called()
        self.refused(r, 400)
        self.assertNotIn("script", r.text)
        self.assertIn('href="/auth/login"', r.text)

    def test_a_hostile_next_falls_back_to_the_front_page(self):
        for target in ("//evil.com", "https://evil.com", "/\\evil.com", "/\t/evil.com",
                       "evil.com", "javascript:alert(1)", "/ok\r\nSet-Cookie: x=y", ""):
            self.client.cookies.clear()
            r = self.sign_in(next_path=target)
            self.assertEqual((r.status_code, r.headers["location"]), (302, "/"), repr(target))

    def test_a_next_planted_in_the_state_cookie_is_checked_again(self):
        state = self.start()
        planted = b64(json.dumps({"state": state, "next": "//evil.com"}).encode())
        self.client.cookies.set(auth.STATE_COOKIE, planted)
        self.assertEqual(self.finish(state)[0].headers["location"], "/")

    # -- the session

    def test_a_tampered_cookie_is_refused(self):
        self.sign_in()
        good = self.client.cookies[auth.SESSION_COOKIE]
        payload, signature = good.split(".")
        forged = b64(json.dumps({"email": "stranger@example.com", "exp": time.time() + 9e9}).encode())
        other = auth.sign_session(auth.load({**ENV, "SESSION_SECRET": "t" * 32}), "owner@example.com")
        for value in (forged + "." + signature, payload + "." + signature[:-2], payload, payload + ".",
                      forged, "", ".", "a.b.c", good + "x", other, "é.é"):
            self.assertIsNone(auth.read_session(CONFIG, value), value)
            if value.isascii():
                self.client.cookies.clear()
                self.client.cookies.set(auth.SESSION_COOKIE, value)
                self.assertEqual(self.client.get("/api/ping").status_code, 401, value)
        self.client.cookies.clear()
        self.client.cookies.set(auth.SESSION_COOKIE, good)
        self.assertEqual(self.client.get("/api/ping").status_code, 200)

    def test_a_session_runs_out(self):
        week = 7 * 86400
        old = auth.sign_session(CONFIG, "owner@example.com", now=time.time() - week - 5)
        fresh = auth.sign_session(CONFIG, "owner@example.com", now=time.time() - week + 60)
        self.client.cookies.set(auth.SESSION_COOKIE, old)
        self.assertEqual(self.client.get("/api/ping").status_code, 401)
        self.client.cookies.set(auth.SESSION_COOKIE, fresh)
        self.assertEqual(self.client.get("/api/ping").status_code, 200)

    def test_an_address_taken_off_the_list_is_locked_out_at_once(self):
        self.sign_in()
        self.assertEqual(self.client.get("/api/ping").status_code, 200)
        fewer = auth.load({**ENV, "ALLOWED_EMAILS": "friend@example.com"})
        with mock.patch.object(auth, "CONFIG", fewer):
            self.assertEqual(self.client.get("/api/ping").status_code, 401)
            self.assertEqual(self.client.get("/").status_code, 302)

    def test_signing_out_forgets_the_session_and_does_not_bounce_back_in(self):
        self.sign_in()
        r = self.client.get("/auth/logout")
        self.assertEqual(r.status_code, 200)
        self.assertNotIn("location", r.headers)
        self.assertIn('href="/auth/login"', r.text)
        self.assertFalse(self.signed_in())
        self.assertEqual(self.client.get("/api/ping").status_code, 401)


class Ungated(unittest.TestCase):
    def test_with_nothing_set_the_site_is_as_it_was(self):
        self.assertIsNone(auth.load({}))
        self.assertIsNone(auth.load({name: "  " for name in auth.REQUIRED}))
        with mock.patch.object(auth, "CONFIG", None):
            client = TestClient(gated_app(), follow_redirects=False)
            self.assertEqual(client.get("/api/ping").json(), {"ok": True})
            self.assertEqual(client.get("/some/page").json(), {"page": "some/page"})
            # Untouched, the Cache-Control included.
            self.assertEqual(client.get("/api/names").headers["cache-control"], "public, max-age=300")
            self.assertNotIn("cache-control", client.get("/api/ping").headers)
            for path in ("/auth/login", "/auth/callback?code=c&state=s", "/auth/logout"):
                self.assertEqual(client.get(path).status_code, 404, path)


class Configuration(unittest.TestCase):
    def test_a_half_configured_gate_does_not_start(self):
        for name in auth.REQUIRED:
            for value in (None, "", "   "):
                env = dict(ENV)
                if value is None:
                    del env[name]
                else:
                    env[name] = value
                with self.assertRaises(auth.ConfigError, msg=name) as raised:
                    auth.load(env)
                self.assertIn(name, str(raised.exception))
            with self.assertRaises(auth.ConfigError, msg=name):
                auth.load({name: ENV[name]})
        with self.assertRaises(auth.ConfigError):
            auth.load({"SESSION_DAYS": "7"})

    def test_values_that_would_weaken_the_gate_are_refused(self):
        for change in ({"SESSION_SECRET": "s" * 31}, {"ALLOWED_EMAILS": " , ,"},
                       {"ALLOWED_EMAILS": "owner@example.com, not-an-address"},
                       {"ALLOWED_EMAILS": "owner@example.com; friend@example.com"},
                       {"PUBLIC_URL": "http://eats.example"}, {"PUBLIC_URL": "eats.example"},
                       {"PUBLIC_URL": "https://eats.example/app"},
                       {"SESSION_DAYS": "0"}, {"SESSION_DAYS": "-1"}, {"SESSION_DAYS": "a week"},
                       {"SESSION_DAYS": "nan"}, {"SESSION_DAYS": "inf"}):
            with self.assertRaises(auth.ConfigError, msg=change):
                auth.load({**ENV, **change})

    def test_what_a_good_configuration_reads_as(self):
        self.assertEqual(CONFIG.allowed, {"owner@example.com", "friend@example.com"})
        self.assertEqual(CONFIG.redirect_uri, "https://eats.example/auth/callback")
        self.assertEqual(CONFIG.session_seconds, 7 * 86400)
        self.assertEqual(auth.load({**ENV, "SESSION_DAYS": "0.5"}).session_seconds, 43200)
        self.assertEqual(auth.load({**ENV, "PUBLIC_URL": "http://localhost:8000"}).redirect_uri,
                         "http://localhost:8000/auth/callback")

    def boot(self, extra):
        env = {k: v for k, v in os.environ.items() if k not in auth.REQUIRED and k != "SESSION_DAYS"}
        env.update(extra)
        return subprocess.run([sys.executable, "-c", "import app.main"], cwd=ROOT, env=env,
                              capture_output=True, text=True, timeout=120)

    def test_the_app_itself_refuses_to_boot_half_configured(self):
        # The same thing uvicorn does first. One variable is enough to say
        # the site was meant to be closed.
        r = self.boot({"ALLOWED_EMAILS": "owner@example.com"})
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("half configured", r.stderr)
        self.assertIn("SESSION_SECRET", r.stderr)
        self.assertEqual(self.boot({}).returncode, 0)
        self.assertEqual(self.boot(ENV).returncode, 0)


class TheRealApp(unittest.TestCase):
    """app.main wires the same gate in front of everything it serves."""

    def test_the_gate_is_inside_cors_and_gzip(self):
        order = [m.cls for m in main.app.user_middleware]
        self.assertEqual(order, [CORSMiddleware, GZipMiddleware, auth.SignInGate])

    def test_the_docs_the_schema_and_the_admin_routes_are_gated(self):
        with mock.patch.object(auth, "CONFIG", CONFIG):
            client = TestClient(main.app, base_url="https://eats.example", follow_redirects=False)
            for path in ("/", "/docs", "/redoc", "/index.html"):
                self.assertEqual(client.get(path).status_code, 302, path)
            for path in ("/openapi.json", "/api/ledger", "/api/admin/aliases"):
                self.assertEqual(client.get(path).status_code, 401, path)
            self.assertEqual(client.post("/api/admin/refresh").status_code, 401)
            self.assertEqual(client.get("/auth/login").status_code, 302)
            # A wrong admin token is stopped at the gate, before any route.
            with mock.patch.object(admin, "ADMIN_TOKEN", "s3cret"):
                r = client.get("/api/admin/aliases", headers={"X-Admin-Token": "wrong"})
                self.assertEqual(r.json(), {"error": "sign in", "login": "/auth/login"})

    def test_cors_answers_the_preflight_and_marks_the_refusal(self):
        with mock.patch.object(auth, "CONFIG", CONFIG):
            client = TestClient(main.app, base_url="https://eats.example", follow_redirects=False)
            pre = client.options("/api/ledger", headers={
                "Origin": "https://elsewhere.example", "Access-Control-Request-Method": "GET"})
            self.assertEqual(pre.status_code, 200)
            r = client.get("/api/ledger", headers={"Origin": "https://elsewhere.example"})
            self.assertEqual(r.status_code, 401)
            self.assertEqual(r.headers["access-control-allow-origin"], "*")

    def test_the_admin_check_is_unchanged_behind_the_gate(self):
        with mock.patch.object(admin, "ADMIN_TOKEN", "s3cret"):
            admin.require_token("s3cret")
            for bad in (None, "", "s3cre", "s3cret ", "s3crét"):
                with self.assertRaises(admin.HTTPException) as raised:
                    admin.require_token(bad)
                self.assertEqual(raised.exception.status_code, 401)
        with mock.patch.object(admin, "ADMIN_TOKEN", None):
            with self.assertRaises(admin.HTTPException) as raised:
                admin.require_token(None)
            self.assertEqual(raised.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
