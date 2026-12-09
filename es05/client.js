const net = require('net');
const client = net.createConnection({ port: 3890, host: '127.0.0.1' });

client.on('data', (data) => process.stdout.write(data));
process.stdin.on('data', (data) => client.write(data));
client.on('end', () => process.exit());
client.on('error', (err) => console.error('Errore:', err.message));
