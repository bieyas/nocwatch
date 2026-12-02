const BASE_URL = 'https://librenms.fastkho.online/api/v0';
const TOKEN = 'cdf5f020be272b592cdfe5319037a8a8';
const headers = { 'X-Auth-Token': TOKEN };

async function checkPortDetails() {
  const p32Res = await fetch(`${BASE_URL}/ports/32`, { headers });
  const p32 = await p32Res.json();
  console.log('Port 32 keys:', Object.keys(p32));
  console.log('Port 32 sample:', JSON.stringify(p32, null, 2).slice(0, 500));
}

checkPortDetails();
