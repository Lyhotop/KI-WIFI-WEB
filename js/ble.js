const SERVICE_UUID = '12345678-1234-5678-1234-56789abcdef0';
const CMD_UUID     = '12345678-1234-5678-1234-56789abcdef1';
const DATA_UUID    = '12345678-1234-5678-1234-56789abcdef2';

let cmdChar = null;
let rxStreamBuffer = '';

export async function sendCmd(text) {
    if (!cmdChar) return;
    try {
        await cmdChar.writeValue(new TextEncoder().encode(text));
    } catch (e) {
        console.warn('BLE write error:', e);
    }
}

export async function connectBle({ onConnected, onDisconnected, onMessage }) {
    const device = await navigator.bluetooth.requestDevice({
        filters: [{ name: 'ESP32-WiFi-IDS' }],
        optionalServices: [SERVICE_UUID]
    });

    device.addEventListener('gattserverdisconnected', () => {
        cmdChar = null;
        if (onDisconnected) onDisconnected();
    });

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE_UUID);
    cmdChar = await service.getCharacteristic(CMD_UUID);
    const dataChar = await service.getCharacteristic(DATA_UUID);

    rxStreamBuffer = '';
    const decoder = new TextDecoder();
    await dataChar.startNotifications();
    dataChar.addEventListener('characteristicvaluechanged', (e) => {
        rxStreamBuffer += decoder.decode(e.target.value, { stream: true });
        let nlIdx;
        while ((nlIdx = rxStreamBuffer.indexOf('\n')) !== -1) {
            const line = rxStreamBuffer.slice(0, nlIdx).trim();
            rxStreamBuffer = rxStreamBuffer.slice(nlIdx + 1);
            if (line.length > 0 && onMessage) {
                try {
                    onMessage(JSON.parse(line));
                } catch (err) {}
            }
        }
        if (rxStreamBuffer.length > 4096) rxStreamBuffer = '';
    });

    if (onConnected) onConnected(device.name);
}
