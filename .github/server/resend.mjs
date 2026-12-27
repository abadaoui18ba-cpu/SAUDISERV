// Stands in for Resend on the test server (ci.yml, "Server script"): it takes the emails sent with the
// one key it knows, from the one domain verified there, and refuses the others in Resend's words.
//   node .github/server/resend.mjs <port> <key> <domain>
import { createServer } from 'node:http';

const [port, key, verified] = process.argv.slice(2);

createServer(async (request, response) => {
  const answer = (status, body) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  const refuse = (status, message) => answer(status, { statusCode: status, name: 'validation_error', message });
  if (request.method !== 'POST') return refuse(405, 'Method not allowed');
  let body = '';
  for await (const part of request) body += part;
  const { from, to } = JSON.parse(body);
  const domain = from.replace(/^.*@/, '').replace(/>$/, '');
  if (request.headers.authorization !== `Bearer ${key}`) return refuse(401, 'API key is invalid');
  if (domain !== verified) return refuse(403, `The ${domain} domain is not verified. Please, add and verify your domain on https://resend.com/domains`);
  console.log(`An email from ${from} to ${to.join(', ')}`);
  return answer(200, { id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
}).listen(Number(port), '127.0.0.1');
