import { connectBle, sendCmd } from './ble.js';
import { chartHistory, lastChannelDist, initChannelBars, updateChannelBars, drawChart } from './charts.js';

let isScanning = true;
let lastKnownApCount = -1;
let confirmedTwinCount = 0;
let lastRawChannelDist = new Array(13).fill(0);
let chDistOffset = new Array(13).fill(0);
let pendingChannel = null;

const apMap = new Map();
const incidentLog = [];

const btnConnect     = document.getElementById('btnConnect');
const btnScan        = document.getElementById('btnScan');
const selChannel     = document.getElementById('selChannel');
const btnRefreshAps  = document.getElementById('btnRefreshAps');
const btnClearWl     = document.getElementById('btnClearWl');
const btnLoadHist    = document.getElementById('btnLoadHist');
const btnClearAlerts = document.getElementById('btnClearAlerts');
const btnExportCsv   = document.getElementById('btnExportCsv');
const btnExportJson  = document.getElementById('btnExportJson');

initChannelBars();

btnConnect.addEventListener('click', async () => {
    try {
        await connectBle({
            onConnected: (deviceName) => {
                chDistOffset = new Array(13).fill(0);
                pendingChannel = null;
                chartHistory.length = 0;
                drawChart();

                document.getElementById('dot').classList.add('on');
                document.getElementById('connStatus').textContent = 'Підключено: ' + deviceName;
                [btnScan, selChannel, btnRefreshAps, btnClearWl, btnLoadHist, btnExportCsv, btnExportJson].forEach(el => el.disabled = false);

                setTimeout(() => sendCmd('GET_APS'), 350);
            },
            onDisconnected: () => {
                document.getElementById('dot').classList.remove('on');
                document.getElementById('connStatus').textContent = 'Зʼєднання втрачено';
                [btnScan, selChannel, btnRefreshAps, btnClearWl, btnLoadHist].forEach(el => el.disabled = true);
            },
            onMessage: handleTelemetry
        });
    } catch (e) {
        alert('Помилка підключення BLE: ' + e);
    }
});

function updateBar(barId, valId, stId, current, max) {
    const pct = Math.min(100, Math.round((current / max) * 100));
    const bar = document.getElementById(barId);
    bar.style.width = pct + '%';
    bar.className = 'bar-fill' + (pct >= 100 ? ' high' : (pct >= 50 ? ' med' : ''));
    document.getElementById(valId).textContent = `${current} / ${max}`;
    document.getElementById(stId).textContent = pct >= 100 ? 'ТРИВОГА!' : (pct >= 50 ? 'Підвищено' : 'Норма');
}

function appendAlertCard(data, isHistory) {
    const list = document.getElementById('alertsList');
    if (incidentLog.length === 0) list.textContent = '';

    const sev = data.sev || 'WARNING';
    const time = isHistory ? `Uptime ${data.up}s (NVS)` : new Date().toLocaleTimeString();
    incidentLog.unshift({ time, sev, ...data });

    const item = document.createElement('div');
    item.className = `alert-item sev-${sev}` + (isHistory ? ' hist' : '');

    const titleDiv = document.createElement('div');
    titleDiv.className = 'alert-type';
    titleDiv.textContent = `[${sev}] [${time}] ${data.type} (Ch: ${data.ch})`;

    const metaDiv = document.createElement('div');
    metaDiv.textContent = `BSSID: ${data.bssid} | RSSI: ${data.rssi} dBm`;

    const infoDiv = document.createElement('div');
    infoDiv.style.color = '#cbd5e1';
    infoDiv.style.marginTop = '2px';
    infoDiv.textContent = data.info;

    item.appendChild(titleDiv);
    item.appendChild(metaDiv);
    item.appendChild(infoDiv);
    list.prepend(item);
}

function handleTelemetry(data) {
    if (data.msg === 'stat') {
        isScanning = data.scan === 1;
        btnScan.textContent = isScanning ? 'Пауза' : 'Відновити';
        btnScan.className = isScanning ? '' : 'warn';
        document.getElementById('stCh').textContent = data.fixed > 0 ? `${data.ch} (фікс)` : `${data.ch} (авто)`;
        if (pendingChannel === null && document.activeElement !== selChannel) {
            selChannel.value = String(data.fixed || 0);
        }
        document.getElementById('stAps').textContent = `${data.aps} / 64`;
        document.getElementById('stWl').textContent = `${data.wl} / 8`;
        document.getElementById('stPps').textContent = `${data.pps} / ${data.mu}`;
        document.getElementById('stZ').textContent = data.z.toFixed(2);
        document.getElementById('stZ').style.color = data.z > 3.5 ? '#ef4444' : '#38bdf8';
        document.getElementById('stRx').textContent = `${data.rx || 0} / ${data.drop || 0}`;
        document.getElementById('stHeap').textContent = `${Math.round(data.heap / 1024)}КБ / ${data.gc}`;
        document.getElementById('stNvsA').textContent = `${data.nvsa} / 24`;

        if (data.chd && Array.isArray(data.chd)) {
            lastRawChannelDist = data.chd.slice(0, 13);
            const chConfirmed = pendingChannel === 0
                ? (data.fixed === 0)
                : (data.fixed === pendingChannel || data.ch === pendingChannel);
            if (pendingChannel !== null && chConfirmed) {
                chDistOffset = lastRawChannelDist.slice(0, 13);
                pendingChannel = null;
            }
            const relDist = lastRawChannelDist.map((val, idx) => {
                if (val < (chDistOffset[idx] || 0)) chDistOffset[idx] = 0;
                return val - (chDistOffset[idx] || 0);
            });
            updateChannelBars(relDist);
        }

        const calEl = document.getElementById('calStatus');
        calEl.textContent = data.cal ? 'Baseline EWMA активний' : 'Калібрування базової лінії (15с)...';
        calEl.style.color = data.cal ? '#22c55e' : '#eab308';

        chartHistory.push({ ts: new Date().toISOString(), pps: data.pps, mu: data.mu, z: data.z });
        if (chartHistory.length > 61) chartHistory.shift();
        drawChart();

        updateBar('barDeauth', 'valDeauth', 'stDeauth', data.d || 0, 8);
        updateBar('barBeacon', 'valBeacon', 'stBeacon', data.b || 0, 15);
        updateBar('barProbe',  'valProbe',  'stProbe',  data.pr || 0, 30);
        updateBar('barAuthAssoc', 'valAuthAssoc', 'stAuthAssoc', data.aa || 0, 15);

        if (lastKnownApCount !== -1 && data.aps !== lastKnownApCount) {
            if (data.aps < lastKnownApCount) apMap.clear();
            sendCmd('GET_APS');
        }
        lastKnownApCount = data.aps;
    }
    else if (data.msg === 'alert') {
        appendAlertCard(data, false);
        if ((data.sev === 'CRITICAL' || data.sev === 'WARNING') &&
            (data.type.includes('EVIL_TWIN') || data.type.includes('WHITELIST'))) {
            confirmedTwinCount++;
            const barRogue = document.getElementById('barRogue');
            barRogue.style.width = '100%';
            barRogue.className = 'bar-fill high';
            document.getElementById('valRogue').textContent = confirmedTwinCount + ' інц.';
            document.getElementById('stRogue').textContent = 'ВИЯВЛЕНО ПІДМІНУ!';
            sendCmd('GET_APS');
        }
    }
    else if (data.msg === 'hist') {
        appendAlertCard(data, true);
    }
    else if (data.msg === 'ap') {
        apMap.set(data.bssid, data);
        renderApTable();
    }
}

function makeTag(text, cls) {
    const span = document.createElement('span');
    span.className = 'tag ' + cls;
    span.textContent = text;
    return span;
}

function renderApTable() {
    const tbody = document.getElementById('apTableBody');
    tbody.textContent = '';
    const aps = Array.from(apMap.values()).sort((a, b) => b.wl - a.wl || b.rssi - a.rssi);

    const ssidCounts = {};
    for (const ap of aps) {
        if (ap.ssid) ssidCounts[ap.ssid] = (ssidCounts[ap.ssid] || 0) + 1;
    }

    for (const ap of aps) {
        const isMultiAp = ap.ssid && ssidCounts[ap.ssid] > 1;
        const tr = document.createElement('tr');

        const tdSsid = document.createElement('td');
        const bSsid = document.createElement('b');
        bSsid.textContent = ap.ssid || '<прихована>';
        tdSsid.appendChild(bSsid);

        const tdBssid = document.createElement('td');
        tdBssid.className = 'mono';
        tdBssid.textContent = ap.bssid;

        const tdCh = document.createElement('td');
        tdCh.textContent = `Ch ${ap.ch} / ${ap.rssi} dBm`;

        const tdSec = document.createElement('td');
        const bSec = document.createElement('b');
        bSec.textContent = ap.sec + ' ';
        tdSec.appendChild(bSec);
        if (ap.pmf === 2) tdSec.appendChild(makeTag('PMF:Req', 'tag-grn'));
        else if (ap.pmf === 1) tdSec.appendChild(makeTag('PMF:Cap', 'tag-yel'));
        else tdSec.appendChild(makeTag('No PMF', 'tag-red'));

        const tdScore = document.createElement('td');
        const bScore = document.createElement('b');
        bScore.style.color = ap.sc >= 80 ? '#22c55e' : (ap.sc >= 55 ? '#eab308' : '#ef4444');
        bScore.textContent = `${ap.sc}/100`;
        tdScore.appendChild(bScore);

        const tdAudit = document.createElement('td');
        if (ap.wl === 1) tdAudit.appendChild(makeTag('TRUSTED', 'tag-blu'));
        if (isMultiAp && ap.wl === 0) tdAudit.appendChild(makeTag('Multi-SSID', 'tag-yel'));
        if (ap.sec === 'OPEN' || ap.sec === 'WEP' || ap.sec === 'WPA1-TKIP') tdAudit.appendChild(makeTag('Слабке шифр.', 'tag-red'));
        if (ap.pmf === 0 && ap.sec !== 'OPEN') tdAudit.appendChild(makeTag('No PMF', 'tag-yel'));
        if (ap.wps === 1) tdAudit.appendChild(makeTag('WPS', 'tag-yel'));

        if (ap.wl !== 1) {
            const btn = document.createElement('button');
            btn.style.padding = '2px 6px';
            btn.style.fontSize = '10px';
            btn.style.marginLeft = '4px';
            btn.textContent = '+Whitelist';
            btn.addEventListener('click', () => sendCmd('WL_ADD:' + ap.bssid));
            tdAudit.appendChild(btn);
        }

        tr.appendChild(tdSsid);
        tr.appendChild(tdBssid);
        tr.appendChild(tdCh);
        tr.appendChild(tdSec);
        tr.appendChild(tdScore);
        tr.appendChild(tdAudit);
        tbody.appendChild(tr);
    }
}

function downloadFile(filename, mime, content) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
}

btnExportCsv.addEventListener('click', () => {
    let csv = 'SSID,BSSID,Channel,RSSI_dBm,Security,PMF,WPS,Config_Index,Whitelisted\n';
    for (const ap of apMap.values()) {
        const safeSsid = (ap.ssid || '').replace(/"/g, '""');
        csv += `"${safeSsid}",${ap.bssid},${ap.ch},${ap.rssi},${ap.sec},${ap.pmf},${ap.wps},${ap.sc},${ap.wl}\n`;
    }
    downloadFile('wids_audit_report.csv', 'text/csv;charset=utf-8;', csv);
});

btnExportJson.addEventListener('click', () => {
    const report = {
        timestamp: new Date().toISOString(),
        channel_packet_distribution: lastChannelDist,
        ewma_timeseries: chartHistory,
        access_points: Array.from(apMap.values()),
        incidents: incidentLog
    };
    downloadFile('wids_experiment_report.json', 'application/json', JSON.stringify(report, null, 2));
});

btnScan.addEventListener('click', () => sendCmd(isScanning ? 'SCAN:0' : 'SCAN:1'));

selChannel.addEventListener('change', (e) => {
    pendingChannel = parseInt(e.target.value, 10);
    chartHistory.length = 0;
    drawChart();
    updateChannelBars(new Array(13).fill(0));
    const calEl = document.getElementById('calStatus');
    calEl.textContent = 'Перемикання каналу...';
    calEl.style.color = '#eab308';
    sendCmd('CH:' + e.target.value);
});

btnRefreshAps.addEventListener('click', () => { apMap.clear(); renderApTable(); sendCmd('GET_APS'); });
btnClearWl.addEventListener('click', () => sendCmd('WL_CLEAR'));
btnLoadHist.addEventListener('click', () => sendCmd('GET_HIST'));
btnClearAlerts.addEventListener('click', () => {
    incidentLog.length = 0;
    confirmedTwinCount = 0;
    const barRogue = document.getElementById('barRogue');
    barRogue.style.width = '0%';
    barRogue.className = 'bar-fill';
    document.getElementById('valRogue').textContent = '0 інц.';
    document.getElementById('stRogue').textContent = 'Чисто';
    const list = document.getElementById('alertsList');
    list.textContent = '';
    const empty = document.createElement('div');
    empty.style.color = 'var(--muted)';
    empty.style.fontSize = '13px';
    empty.textContent = 'Журнал очищено.';
    list.appendChild(empty);
    sendCmd('CLEAR_HIST');
});

drawChart();
