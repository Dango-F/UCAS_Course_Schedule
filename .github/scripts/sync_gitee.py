"""Publish only the verified Android release pair. No third-party dependencies."""
import hashlib
import json
import os
import re
import secrets
import sys
import time
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

GITHUB = "https://github.com/Dango-F/UCAS_Course_Schedule"
SOURCE = GITHUB.replace("github.com", "api.github.com/repos") + "/releases"
GITEE = "https://gitee.com/yukidangofan/ucas-course-schedule"
TARGET = GITEE.replace("gitee.com/", "gitee.com/api/v5/repos/") + "/releases"
TAG = re.compile(r"v\d+\.\d+\.\d+", re.ASCII)
LIMIT = 100 * 1024 * 1024


class SyncError(Exception):
    pass


class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if req.get_method() != "GET" or req.has_header("Authorization") or not newurl.startswith("https://"):
            raise SyncError("Refusing unsafe redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def request(url, *, method="GET", data=None, content_type=None, limit=2**20, optional=False):
    # Reads are public. Never put a credential in a URL, log or redirect.
    headers = {"User-Agent": "Lakeside-Release-Sync"}
    if url.startswith(SOURCE + "/") and os.getenv("GH_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["GH_TOKEN"]
    if content_type:
        headers["Content-Type"] = content_type
    req = Request(url, data=data, method=method, headers=headers)
    attempts = 4 if method == "GET" else 1
    timeout = 75 if data or limit > 2**20 else 20
    # A single APK upload from a hosted runner can exceed 75 seconds.
    if method == "POST" and data and len(data) > 2**20:
        timeout = 420
    for attempt in range(attempts):
        try:
            with build_opener(SafeRedirect).open(req, timeout=timeout) as response:
                body = response.read(limit + 1)
                if len(body) > limit:
                    raise SyncError(f"Oversized response from {url}")
                return body
        except HTTPError as exc:
            if optional and exc.code == 404:
                return None
            reason = f"HTTP {exc.code}"
            if exc.code not in (408, 429, 500, 502, 503, 504):
                break
        except URLError as exc:
            reason = type(exc.reason).__name__
        except (OSError, HTTPException) as exc:
            reason = type(exc).__name__
        if attempt + 1 < attempts:
            time.sleep(3 * 2**attempt)
    raise SyncError(f"{method} {url} failed ({reason}). Check permissions or rerun the workflow.")


def get_release(endpoint, tag="", optional=False):
    url = endpoint + ("/tags/" + tag if tag else "/latest")
    data = request(url, optional=optional)
    if data is None:
        return None
    release = json.loads(data)
    # A missing Gitee tag can return HTTP 200 with a JSON null instead of 404.
    if optional and release is None:
        return None
    if not isinstance(release, dict):
        raise SyncError(f"Expected a release object from {url}")
    # Gitee's web editor saves CRLF, while GitHub's API usually returns LF.
    release["body"] = (release.get("body") or "").replace("\r\n", "\n").strip()
    return release


def download(base, tag, name, size):
    return request(f"{base}/releases/download/{tag}/{name}", limit=size)


def verified_files(release):
    tag = release["tag_name"]
    version = tag[1:]
    apk = f"LakesideSchedule-{version}.apk"
    files = {}
    for name in ("update.json", apk):
        assets = [a for a in release["assets"] if a["name"] == name and a["state"] == "uploaded"]
        if len(assets) != 1 or not 0 < assets[0]["size"] <= (65536 if name == "update.json" else LIMIT):
            raise SyncError(f"Missing or invalid GitHub asset: {name}")
        asset = assets[0]
        payload = download(GITHUB, tag, name, asset["size"])
        digest = hashlib.sha256(payload).hexdigest()
        if len(payload) != asset["size"] or (asset.get("digest") and asset["digest"] != "sha256:" + digest):
            raise SyncError(f"GitHub file verification failed: {name}")
        files[name] = payload

    meta = json.loads(files["update.json"])
    if (meta.get("versionName") != version or type(meta.get("versionCode")) is not int
            or meta["versionCode"] <= 0 or meta.get("apk") != apk or meta.get("size") != len(files[apk])
            or meta.get("sha256") != hashlib.sha256(files[apk]).hexdigest()):
        raise SyncError("Tag, version, filename, size or SHA-256 mismatch in update.json")
    return {apk: files[apk], "update.json": files["update.json"]}


def write_release(token, fields, rid=None):
    payload = dict(fields, access_token=token)
    if rid is None:
        payload.update(target_commitish="master", prerelease=True)
    url = TARGET if rid is None else f"{TARGET}/{rid}"
    response = request(url, method="POST" if rid is None else "PATCH",
                       data=json.dumps(payload).encode(), content_type="application/json")
    return json.loads(response)


def upload(token, rid, filename, data):
    boundary = secrets.token_hex(24)
    mime = "application/json" if filename == "update.json" else "application/vnd.android.package-archive"
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="access_token"\r\n\r\n{token}\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            f'Content-Type: {mime}\r\n\r\n').encode() + data + f"\r\n--{boundary}--\r\n".encode()
    request(f"{TARGET}/{rid}/attach_files", method="POST", data=body,
            content_type="multipart/form-data; boundary=" + boundary)


def check_existing(release, tag, files):
    names = set()
    for asset in release["assets"]:
        name = asset["name"]
        if name not in files:
            continue  # Gitee also lists source archives.
        url = f"{GITEE}/releases/download/{tag}/{name}"
        if name in names or asset["browser_download_url"] != url:
            raise SyncError(f"Unexpected Gitee asset: {name}")
        if download(GITEE, tag, name, len(files[name])) != files[name]:
            raise SyncError(f"Conflicting Gitee asset {name}. Existing files were preserved.")
        names.add(name)
    return names


def sync(tag, token, refresh=False, verify_only=False):
    if tag and not TAG.fullmatch(tag):
        print("Skipping non-stable tag")
        return
    source = get_release(SOURCE, tag)
    if source.get("draft") is not False or source.get("prerelease") is not False:
        print("Skipping draft or pre-release")
        return
    if tag and source["tag_name"] != tag:
        raise SyncError("GitHub tag mismatch")
    tag = source["tag_name"]
    if not TAG.fullmatch(tag):
        raise SyncError("Expected vMAJOR.MINOR.PATCH")
    if not token and not verify_only:
        raise SyncError("Set UCAS_COURSE_SCHEDULE_GITEE_RELEASE_TOKEN in the repository Actions secrets")
    files = verified_files(source)
    print(f"{tag}: verified GitHub APK, size and SHA-256", flush=True)
    fields = dict(tag_name=tag, name=source["name"] or tag, body=source["body"] or tag, prerelease=False)
    target = get_release(TARGET, tag, optional=True)
    if verify_only:
        if not target or any(target.get(k) != v for k, v in fields.items()):
            raise SyncError("The public releases do not match")
        if check_existing(target, tag, files) != set(files):
            raise SyncError("Missing public attachments")
        print(f"{tag}: Gitee matches GitHub. No writes requested.")
        return
    if target is None:
        # Keep the incomplete release out of the app's stable update feed.
        target = write_release(token, fields)
    rid = int(target["id"])
    if target["tag_name"] != tag or rid <= 0:
        raise SyncError("Gitee tag or ID mismatch")
    existing = check_existing(target, tag, files)
    for name, data in files.items():
        if name not in existing:
            print(f"Uploading {name}", flush=True)
            upload(token, rid, name, data)

    if existing != set(files):
        target = get_release(TARGET, tag)
        if target["id"] != rid or check_existing(target, tag, files) != set(files):
            raise SyncError("Gitee uploads not yet available. Rerun to resume.")
    if refresh or any(target.get(k) != v for k, v in fields.items()):
        # A manual run also verifies write access using the current official notes.
        current = get_release(SOURCE, tag)
        if (current["draft"] or current["prerelease"] or current["id"] != source["id"]
                or current["updated_at"] != source["updated_at"]):
            raise SyncError("GitHub release changed while syncing. Rerun to resume.")
        write_release(token, fields, rid)
        target = get_release(TARGET, tag)
    if any(target.get(k) != v for k, v in fields.items()):
        raise SyncError("Gitee metadata verification failed")
    print(f"Verified public APK and update.json: {GITEE}/releases/tag/{tag}")


if __name__ == "__main__":
    try:
        sync(os.getenv("RELEASE_TAG", ""), os.getenv("UCAS_COURSE_SCHEDULE_GITEE_RELEASE_TOKEN", ""),
             refresh=os.getenv("GITHUB_EVENT_NAME") == "workflow_dispatch",
             verify_only=os.getenv("VERIFY_ONLY") == "true")
    except (SyncError, ValueError, KeyError, TypeError) as exc:
        sys.exit(str(exc) if isinstance(exc, SyncError) else "Unexpected release API response")
