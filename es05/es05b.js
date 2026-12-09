const net = require('net');

const PORT = 3890;
const HOST = '127.0.0.1';
const IDLE_TIMEOUT_MS = 60000; // 60 secondi di inattività

// Set per tracciare i socket attivi (utile per il graceful shutdown)
const activeSockets = new Set();

// Oggetto per le statistiche globali del server
const stats = {
    startTime: Date.now(),
    totalConnections: 0,
    activeConnections: 0,
    messagesReceived: 0,
    bytesRead: 0,
    bytesWritten: 0
};

// Funzione di supporto per inviare dati e aggiornare i byte scritti
function sendToClient(socket, message) {
    if (!socket.destroyed) {
        socket.write(message);
        stats.bytesWritten += Buffer.byteLength(message, 'utf8');
    }
}

const server = net.createServer((socket) => {
    // 1. Inizializzazione connessione
    stats.totalConnections++;
    stats.activeConnections++;
    activeSockets.add(socket);

    const clientId = `${socket.remoteAddress}:${socket.remotePort}`;
    console.log(`[+] Nuova connessione: ${clientId} (Attivi: ${stats.activeConnections})`);

    // Configurazione timeout per inattività
    socket.setTimeout(IDLE_TIMEOUT_MS);

    sendToClient(socket, 'Benvenuto sul Server TCP Echo!\nDigita "help" per i comandi disponibili.\n> ');

    // 2. Ricezione dati
    socket.on('data', (chunk) => {
        stats.bytesRead += chunk.length;
        
        // Il flusso TCP può accorpare più righe; dividiamo per newline
        const rawInput = chunk.toString('utf8');
        const lines = rawInput.split(/\r?\n/);

        for (const line of lines) {
            const message = line.trim();
            if (!message) continue; // Ignora righe vuote

            stats.messagesReceived++;
            const command = message.toLowerCase();

            // 3. Gestione comandi speciali
            if (command === 'help') {
                const helpText = 
                    '\n--- COMANDI DISPONIBILI ---\n' +
                    '  help  : Mostra questo messaggio\n' +
                    '  stats : Mostra le statistiche del server\n' +
                    '  quit  : Chiude la connessione\n' +
                    '  <txt> : Qualsiasi altro testo riceverà un Echo\n' +
                    '---------------------------\n> ';
                sendToClient(socket, helpText);

            } else if (command === 'stats') {
                const uptimeSec = Math.floor((Date.now() - stats.startTime) / 1000);
                const statsText = 
                    '\n--- STATISTICHE SERVER ---\n' +
                    `  Uptime              : ${uptimeSec}s\n` +
                    `  Connessioni attive  : ${stats.activeConnections}\n` +
                    `  Connessioni totali  : ${stats.totalConnections}\n` +
                    `  Messaggi elaborati  : ${stats.messagesReceived}\n` +
                    `  Traffico ricevuto   : ${stats.bytesRead} bytes\n` +
                    `  Traffico inviato    : ${stats.bytesWritten} bytes\n` +
                    '--------------------------\n> ';
                sendToClient(socket, statsText);

            } else if (command === 'quit') {
                sendToClient(socket, 'Disconnessione in corso. Arrivederci!\n');
                socket.end(); // Chiusura ordinata (invia FIN)
                return;

            } else {
                // Comportamento standard Echo
                sendToClient(socket, `Echo: ${message}\n> `);
            }
        }
    });

    // 4. Gestione Timeout
    socket.on('timeout', () => {
        console.log(`[!] Timeout inattività per ${clientId}`);
        sendToClient(socket, '\nConnessione chiusa per inattività.\n');
        socket.end();
    });

    // 5. Gestione Errori del singolo socket
    socket.on('error', (err) => {
        console.error(`[x] Errore sul socket ${clientId}: ${err.message}`);
    });

    // 6. Pulizia alla chiusura definitiva del socket
    socket.on('close', () => {
        if (activeSockets.has(socket)) {
            activeSockets.delete(socket);
            stats.activeConnections--;
            console.log(`[-] Disconnesso: ${clientId} (Attivi: ${stats.activeConnections})`);
        }
    });
});

// Gestione errori a livello di server (es. porta già occupata)
server.on('error', (err) => {
    console.error(`[ERRORE SERVER] ${err.message}`);
    process.exit(1);
});

// Avvio del server
server.listen(PORT, HOST, () => {
    console.log(`Server TCP Echo in ascolto su ${HOST}:${PORT}`);
    console.log(`Timeout di inattività impostato a ${IDLE_TIMEOUT_MS / 1000} secondi.`);
    console.log('Premi CTRL+C per arrestare il server in modo ordinato.\n');
});

// 7. Graceful Shutdown con CTRL+C
process.on('SIGINT', () => {
    console.log('\n[!] Ricevuto CTRL+C. Avvio chiusura ordinata del server...');

    // Smette di accettare nuove connessioni
    server.close(() => {
        console.log('[OK] Tutte le connessioni chiuse. Server arrestato.');
        process.exit(0);
    });

    // Avvisa e chiude tutti i client attualmente connessi
    for (const socket of activeSockets) {
        sendToClient(socket, '\n[AVVISO] Il server si sta spegnendo. Connessione terminata.\n');
        socket.end();
    }

    // Timer di sicurezza: forza la chiusura dopo 5 secondi se qualche client non risponde
    setTimeout(() => {
        console.log('[!] Chiusura forzata dei socket residui.');
        for (const socket of activeSockets) {
            socket.destroy();
        }
        process.exit(1);
    }, 5000).unref();
});
