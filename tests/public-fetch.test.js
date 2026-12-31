import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchPublic,isPublicAddress,validatePublicUrl} from '../packages/importer/src/public-fetch.js';
test('remote imports reject private, loopback, reserved and metadata IPs',async()=>{
 for(const ip of ['127.0.0.1','10.0.0.1','172.16.1.1','192.168.0.1','169.254.169.254','100.64.0.1','::1','::ffff:127.0.0.1','fc00::1','fe80::1','2001:db8::1'])assert.equal(isPublicAddress(ip),false,ip);
 for(const ip of ['8.8.8.8','1.1.1.1','2606:4700:4700::1111'])assert.equal(isPublicAddress(ip),true,ip);
 for(const u of ['http://127.0.0.1','http://localhost','http://[::1]','http://169.254.169.254','file:///tmp/a','https://user:pass@example.com','http://example.com:8080'])await assert.rejects(fetchPublic(u),/private|public|local network/i,u);
 assert.equal(validatePublicUrl('https://example.com/path').host,'example.com');
});
