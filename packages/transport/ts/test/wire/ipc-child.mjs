// Echoes every message back to the parent and exits once the parent disconnects.
process.on('message', (message) => process.send(message, () => {}));
