import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { describe, it } from 'node:test';
import { isAllowedHost, validateRequest } from '../../src/dev/server.ts';

const BOUND_HOST = '127.0.0.1';
const PORT = 10101;

function request(method: string, headers: Record<string, string>): IncomingMessage {
	return { method, headers } as unknown as IncomingMessage;
}

describe('isAllowedHost', () => {
	it('rejects a missing or empty host', () => {
		assert.equal(isAllowedHost(undefined, BOUND_HOST, PORT), false);
		assert.equal(isAllowedHost('', BOUND_HOST, PORT), false);
	});

	it('allows the loopback aliases', () => {
		for (const host of ['localhost', '127.0.0.1', '[::1]']) {
			assert.equal(isAllowedHost(`${host}:${PORT}`, BOUND_HOST, PORT), true);
		}
	});

	it('allows the configured bind host', () => {
		assert.equal(isAllowedHost(`127.0.0.1:${PORT}`, '127.0.0.1', PORT), true);
	});

	it('brackets an IPv6 bind host', () => {
		assert.equal(isAllowedHost(`[::1]:${PORT}`, '::1', PORT), true);
	});

	it('rejects an unknown host', () => {
		assert.equal(isAllowedHost(`evil.example:${PORT}`, BOUND_HOST, PORT), false);
	});

	it('rejects a host with the wrong port', () => {
		assert.equal(isAllowedHost(`localhost:${PORT + 1}`, BOUND_HOST, PORT), false);
	});

	it('treats an omitted port as 80', () => {
		assert.equal(isAllowedHost('localhost', BOUND_HOST, 80), true);
		assert.equal(isAllowedHost('localhost', BOUND_HOST, PORT), false);
	});

	it('accepts an explicit default port for http', () => {
		assert.equal(isAllowedHost('localhost:80', BOUND_HOST, 80), true);
	});

	it('accepts a full http origin', () => {
		assert.equal(isAllowedHost(`http://localhost:${PORT}`, BOUND_HOST, PORT), true);
	});

	it('rejects a non-http origin', () => {
		assert.equal(isAllowedHost(`https://localhost:${PORT}`, BOUND_HOST, PORT), false);
	});

	it('rejects host values that hide extra URL parts', () => {
		for (const host of [
			'localhost#evil.example',
			'localhost/path',
			'localhost?x=1',
			'evil.example@localhost',
			`localhost:${PORT}:evil`,
			'localhost:',
		]) {
			assert.equal(isAllowedHost(host, BOUND_HOST, PORT), false, host);
		}
	});

	it('still allows loopback when bound to a wildcard', () => {
		assert.equal(isAllowedHost(`localhost:${PORT}`, '0.0.0.0', PORT), true);
		assert.equal(isAllowedHost(`192.168.1.5:${PORT}`, '0.0.0.0', PORT), false);
	});
});

describe('validateRequest', () => {
	it('allows same-origin reads', () => {
		const req = request('GET', { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}` });
		assert.equal(validateRequest(req, BOUND_HOST, PORT), null);
	});

	it('allows reads without an origin', () => {
		const req = request('GET', { host: `localhost:${PORT}` });
		assert.equal(validateRequest(req, BOUND_HOST, PORT), null);
	});

	it('rejects cross-origin reads', () => {
		const req = request('GET', {
			host: `localhost:${PORT}`,
			origin: 'http://evil.example',
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('rejects reads from an unknown host', () => {
		const req = request('GET', { host: `evil.example:${PORT}` });
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('allows mutations with a matching origin', () => {
		const req = request('POST', {
			host: `localhost:${PORT}`,
			origin: `http://localhost:${PORT}`,
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT), null);
	});

	it('allows an IPv6 origin', () => {
		const req = request('POST', {
			host: `[::1]:${PORT}`,
			origin: `http://[::1]:${PORT}`,
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT), null);
	});

	it('rejects mutations without an origin', () => {
		const req = request('POST', { host: `localhost:${PORT}` });
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('rejects mutations with a cross-origin origin', () => {
		const req = request('POST', {
			host: `localhost:${PORT}`,
			origin: 'http://evil.example',
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('rejects mutations whose origin port differs from the server port', () => {
		const req = request('POST', {
			host: `localhost:${PORT}`,
			origin: `http://localhost:${PORT + 1}`,
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('rejects mutations with a non-http origin', () => {
		const req = request('POST', {
			host: `localhost:${PORT}`,
			origin: `https://localhost:${PORT}`,
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('rejects mutations with a malformed origin', () => {
		const req = request('POST', { host: `localhost:${PORT}`, origin: 'not a url' });
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('rejects mutations with a path in the origin', () => {
		const req = request('POST', {
			host: `localhost:${PORT}`,
			origin: `http://localhost:${PORT}/path`,
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});

	it('rejects mutations with userinfo in the origin', () => {
		const req = request('POST', {
			host: `localhost:${PORT}`,
			origin: `http://evil.example@localhost:${PORT}`,
		});
		assert.equal(validateRequest(req, BOUND_HOST, PORT)?.status, 403);
	});
});
