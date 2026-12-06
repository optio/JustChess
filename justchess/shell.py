"""The app shell: ``templates/index.html`` with the page's gameplay settings and the version.

The page routes (``/``, ``/r/{code}``, ``/learn...``) answer with this HTML,
rendered once when the app is built. On Vercel the build also writes it to
``static/app-shell.html`` (``python -m justchess.shell --write ...`` in
``vercel.json``'s installCommand), and ``vercel.json`` rewrites the page paths
to that file. The CDN then serves the page, so a first visit no longer waits
for a Python function to start (issue #7). The function keeps the same routes
as a fallback, and they answer the same HTML.

Everything in the shell is fixed for a build: ``gameplay.yaml``'s client
settings (no environment override touches them) and the build's version.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from jinja2 import Environment, FileSystemLoader

from justchess import gameplay as gameplay_module
from justchess.version import resolve_version

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "templates"
STATIC_SHELL = "app-shell.html"  # under static/, served at /static/app-shell.html


def render(settings: gameplay_module.Gameplay | None = None, version: str | None = None) -> str:
    """The shell's HTML for these settings (default: gameplay.yaml) and version (default: this build's)."""
    settings = settings if settings is not None else gameplay_module.load_gameplay()
    version = version if version is not None else resolve_version()
    env = Environment(loader=FileSystemLoader(str(TEMPLATES)), autoescape=True)  # as Starlette's Jinja2Templates
    return env.get_template("index.html").render(gameplay=settings.client_json(), version=version)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Write the app shell for the CDN (Vercel build step).")
    parser.add_argument("--write", type=Path, required=True, help="target file, e.g. static/app-shell.html")
    args = parser.parse_args(argv)
    args.write.write_text(render(), encoding="utf-8")
    print(f"Wrote the app shell to {args.write}")


if __name__ == "__main__":
    main()
