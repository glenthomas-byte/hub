"""Code server: serves the hub's UI (lib/: loader, theme, library, views) to pages hosted elsewhere.

It serves static code only. It never fetches or proxies content: the browser reads index.json and every data file
from the site that hosts the page.

    .venv/bin/python server.py                 # http://localhost:8000/lib/loader.js
    HUB_PORT=9000 .venv/bin/python server.py

Also serves this repo's template page and example content at / for local development.
"""
import os
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent
app = FastAPI(title="hub code server", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def headers(request: Request, call_next):
    # Browsers on https pages ask before loading from a local address (Private Network Access preflight).
    if request.method == "OPTIONS":
        resp = Response(status_code=204)
    else:
        resp = await call_next(request)
    origin = request.headers.get("origin")
    resp.headers["Access-Control-Allow-Origin"] = origin or "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, HEAD, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = request.headers.get("access-control-request-headers", "*")
    resp.headers["Access-Control-Allow-Private-Network"] = "true"
    resp.headers["Vary"] = "Origin"
    resp.headers["Cache-Control"] = "no-store"  # a code change shows on the next refresh
    return resp


app.mount("/lib", StaticFiles(directory=ROOT / "lib"), name="lib")
app.mount("/example", StaticFiles(directory=ROOT / "example"), name="example")


@app.get("/")
def index():
    return FileResponse(ROOT / "index.html")


@app.get("/frame.html")
def frame():
    return FileResponse(ROOT / "frame.html")


async def _serve(port):
    # Listen on both loopback addresses (and nothing else), so "localhost" works whichever one the browser resolves,
    # and the server is never reachable from other machines.
    import asyncio
    servers = [uvicorn.Server(uvicorn.Config(app, host=h, port=port)) for h in ("127.0.0.1", "::1")]
    await asyncio.gather(*(s.serve() for s in servers))


if __name__ == "__main__":
    import asyncio
    asyncio.run(_serve(int(os.environ.get("HUB_PORT", "8000"))))
