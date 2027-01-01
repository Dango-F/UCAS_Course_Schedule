import hashlib
import json
import unittest
from copy import deepcopy
from unittest.mock import patch

import sync_gitee as sync


class UploadTest(unittest.TestCase):
    @patch.object(sync, "build_opener")
    def test_slow_apk_upload_is_not_repeated_on_timeout(self, opener):
        send = opener.return_value.open
        send.side_effect = sync.URLError(TimeoutError())
        with self.assertRaisesRegex(sync.SyncError, "TimeoutError"):
            sync.upload("secret-value", 8, "course.apk", bytes(2**20))
        send.assert_called_once()
        self.assertGreater(send.call_args.kwargs["timeout"], 75)


class MirrorTest(unittest.TestCase):
    def setUp(self):
        self.tag = "v2.0.2"
        self.apk = "LakesideSchedule-2.0.2.apk"
        binary = b"test apk"
        meta = dict(versionName="2.0.2", versionCode=11, apk=self.apk, size=len(binary),
                    sha256=hashlib.sha256(binary).hexdigest())
        self.files = {self.apk: binary, "update.json": json.dumps(meta).encode()}
        self.source = dict(id=4, name="湖畔课表", body="更新说明", tag_name=self.tag,
                           prerelease=False, draft=False, updated_at="2027-01-01",
                           assets=[dict(name=n, state="uploaded", size=len(v)) for n, v in self.files.items()])
        self.target = None
        self.missing_tag_response = None
        self.remote = {}
        self.calls = []
        mock = patch.object(sync, "request", side_effect=self.api)
        self.request = mock.start()
        self.addCleanup(mock.stop)

    def api(self, url, method="GET", data=None, **kw):
        if method == "GET":
            if url.startswith(sync.SOURCE + "/"):
                return json.dumps(self.source).encode()
            if url.startswith(sync.TARGET + "/tags/"):
                return json.dumps(self.target).encode() if self.target else self.missing_tag_response
            name = url.split("/")[-1]
            return (self.files if url.startswith(sync.GITHUB + "/") else self.remote)[name]
        self.assertTrue(url.startswith(sync.TARGET))
        self.assertNotIn("secret-value", url)
        self.assertIn(b"secret-value", data)
        if url.endswith("/attach_files"):
            self.assertEqual(url, sync.TARGET + "/8/attach_files")
            name = data.split(b'filename="')[1].split(b'"')[0].decode()
            self.assertIn(self.files[name], data)
            self.remote[name] = self.files[name]
            self.target["assets"].append(dict(name=name, browser_download_url=
                f"{sync.GITEE}/releases/download/{self.tag}/{name}"))
            self.calls.append(name)
            return b"{}"
        fields = json.loads(data)
        fields.pop("access_token")
        if method == "POST":
            self.assertTrue(fields["prerelease"])
            self.assertEqual(fields["target_commitish"], "master")
            self.target = dict(id=8, assets=[])
        else:
            self.assertEqual((method, url), ("PATCH", sync.TARGET + "/8"))
            self.assertEqual(self.remote, self.files)
            self.assertFalse(fields["prerelease"])
        self.calls.append(method)
        self.target.update(fields)
        return json.dumps(self.target).encode()

    def run_sync(self):
        sync.sync(self.tag, "secret-value")

    def test_missing_gitee_tag_as_json_null(self):
        self.missing_tag_response = b"null"
        self.run_sync()
        self.assertEqual(self.calls, ["POST", self.apk, "update.json", "PATCH"])
        self.assertFalse(self.target["prerelease"])
        self.calls.clear()
        self.run_sync()
        self.assertFalse(self.calls)

    def test_only_optional_lookups_accept_null(self):
        self.missing_tag_response = b"null"
        with self.assertRaises(sync.SyncError):
            sync.get_release(sync.TARGET, self.tag)
        self.missing_tag_response = b"[]"
        with self.assertRaises(sync.SyncError):
            self.run_sync()
        self.assertFalse(self.calls)

    def test_skip_nonstable(self):
        sync.sync("v2.0.2-rc.1", "")
        self.request.assert_not_called()
        for flag in ("draft", "prerelease"):
            self.source[flag] = True
            sync.sync(self.tag, "")
            self.source[flag] = False
        self.assertEqual(self.request.call_count, 2)
        self.assertFalse(self.calls)

    def test_publish_replay_and_edit(self):
        self.source["assets"].append(dict(name="test.apk", state="uploaded", size=100))
        self.run_sync()
        self.assertEqual(self.calls, ["POST", self.apk, "update.json", "PATCH"])
        self.calls.clear()
        self.run_sync()
        self.assertFalse(self.calls)
        self.source["body"] = "修改说明"
        self.run_sync()
        self.assertEqual(self.calls, ["PATCH"])
        self.assertEqual(self.target["body"], "修改说明")

    def test_resume(self):
        self.run_sync()
        self.calls.clear()
        self.target["prerelease"] = True
        self.target["assets"].pop()
        self.remote.pop("update.json")
        self.run_sync()
        self.assertEqual(self.calls, ["update.json", "PATCH"])

    def test_conflicting_attachment(self):
        self.run_sync()
        self.calls.clear()
        self.remote[self.apk] = b"changed"
        with self.assertRaises(sync.SyncError):
            self.run_sync()
        self.assertFalse(self.calls)

    def test_missing_or_corrupt_source(self):
        original = deepcopy(self.source)
        files = deepcopy(self.files)
        for problem in ("missing", "checksum", "version", "size", "test"):
            with self.subTest(problem=problem):
                self.source = deepcopy(original)
                self.files = deepcopy(files)
                if problem == "missing":
                    self.source["assets"].pop()
                elif problem == "checksum":
                    self.source["assets"][0]["digest"] = "sha256:bad"
                else:
                    meta = json.loads(self.files["update.json"])
                    meta.update({"version": {"versionName": "2.0.1"}, "size": {"size": 9},
                                 "test": {"apk": "test.apk"}}[problem])
                    self.files["update.json"] = json.dumps(meta).encode()
                    self.source["assets"][1]["size"] = len(self.files["update.json"])
                with self.assertRaises(sync.SyncError):
                    self.run_sync()
                self.assertFalse(self.calls)

    def test_manual_latest(self):
        self.run_sync()
        self.calls.clear()
        sync.sync("", "secret-value", refresh=True)
        self.assertEqual(self.calls, ["PATCH"])

    def test_missing_secret(self):
        with self.assertRaisesRegex(sync.SyncError, "UCAS_COURSE_SCHEDULE_GITEE_RELEASE_TOKEN"):
            sync.sync(self.tag, "")
        self.assertFalse(self.calls)

    def test_public_verification_never_writes(self):
        with self.assertRaises(sync.SyncError):
            sync.sync("", "", verify_only=True)
        self.assertFalse(self.calls)
        self.run_sync()
        self.calls.clear()
        sync.sync("", "", refresh=True, verify_only=True)
        self.assertFalse(self.calls)

    def test_gitee_web_editor_newlines_are_equivalent(self):
        self.source["body"] = "## 更新\n\n- 新功能"
        self.run_sync()
        self.calls.clear()
        self.target["body"] = "## 更新\r\n\r\n- 新功能\r\n"
        sync.sync("", "", verify_only=True)
        self.run_sync()
        self.assertFalse(self.calls)
