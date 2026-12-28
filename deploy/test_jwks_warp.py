import json
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch


class RelayTests(unittest.TestCase):
    def setUp(self):
        with patch('http.server.HTTPServer') as server:
            runpy.run_path(str(Path(__file__).parent / 'jwks-warp/relay.py'))
        handler = server.call_args.args[1]
        self.request = handler.__new__(handler)
        self.request.path = '/auth/v1/.well-known/jwks.json'

    @patch('subprocess.check_output')
    def test_other_paths_and_queries_never_leave_container(self, fetch):
        with patch.object(self.request, 'send_error') as error:
            for path in ['/auth/v1/token', self.request.path + '?url=example.org']:
                self.request.path = path
                self.request.do_GET()
                error.assert_called_with(404)
        fetch.assert_not_called()

    @patch('subprocess.check_output')
    def test_only_fixed_upstream_and_local_proxy(self, fetch):
        fetch.return_value = json.dumps({'keys': [{'kid': 'example'}]}).encode()
        with patch.object(self.request, 'send_response') as response, \
                patch.object(self.request, 'send_header'), patch.object(self.request, 'end_headers'), \
                patch.object(self.request, 'wfile', create=True) as output:
            self.request.do_GET()
            response.assert_called_once_with(200)
            output.write.assert_called_once_with(fetch.return_value)
        args = fetch.call_args.args[0]
        self.assertEqual(args[-3:], ['--proxy', 'socks5h://127.0.0.1:40000',
                         'https://ncncdnnckmyjoklfcttw.supabase.co/auth/v1/.well-known/jwks.json'])

    @patch('subprocess.check_output')
    def test_invalid_response_fails_closed(self, fetch):
        for data in [b'not json', b'{"keys":[]}', b'{"keys":[{"kid":"id","d":"unexpected"}]}']:
            fetch.return_value = data
            with patch.object(self.request, 'send_error') as error:
                self.request.do_GET()
                error.assert_called_once_with(502)
