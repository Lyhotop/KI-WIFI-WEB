export const chartHistory = [];
export let lastChannelDist = new Array(13).fill(0);

export function initChannelBars() {
    const chChartEl = document.getElementById('chChart');
    chChartEl.textContent = '';
    for (let c = 1; c <= 13; c++) {
        const col = document.createElement('div');
        col.className = 'ch-col';
        const fill = document.createElement('div');
        fill.className = 'ch-fill';
        fill.id = 'chFill_' + c;
        fill.style.height = '2px';
        const lbl = document.createElement('div');
        lbl.className = 'ch-lbl';
        lbl.textContent = 'Ch' + c;
        col.appendChild(fill);
        col.appendChild(lbl);
        chChartEl.appendChild(col);
    }
}

export function updateChannelBars(chArr) {
    if (!Array.isArray(chArr) || chArr.length < 13) return;
    lastChannelDist = chArr;
    const maxVal = Math.max(1, ...chArr);
    for (let i = 0; i < 13; i++) {
        const el = document.getElementById('chFill_' + (i + 1));
        if (el) {
            const pct = chArr[i] === 0 ? 5 : Math.max(5, Math.round((chArr[i] / maxVal) * 100));
            el.style.height = pct + '%';
            el.title = `Канал ${i + 1}: ${chArr[i]} пакетів`;
        }
    }
}

export function drawChart() {
    const canvas = document.getElementById('trafficChart');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const padL = 56;
    const padR = 56;
    const padT = 14;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxIntervals = 60;

    const rawMax = chartHistory.length > 0
        ? Math.max(40, ...chartHistory.map(p => Math.max(p.pps, p.mu)))
        : 60;
    const maxPps = Math.ceil(rawMax / 20) * 20;
    const maxZ = 5.0;

    ctx.font = '11px monospace';

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
        const ratio = i / steps;
        const y = padT + plotH - ratio * plotH;

        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();

        ctx.fillStyle = '#38bdf8';
        ctx.textAlign = 'right';
        ctx.fillText(Math.round(ratio * maxPps) + ' pps', padL - 8, y + 4);

        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'left';
        ctx.fillText('Z:' + (ratio * maxZ).toFixed(1), padL + plotW + 8, y + 4);
    }

    const yThresh = padT + plotH - (3.5 / maxZ) * plotH;
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.6)';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(padL, yThresh);
    ctx.lineTo(padL + plotW, yThresh);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#f87171';
    ctx.textAlign = 'right';
    ctx.fillText('Поріг Z=3.5', padL + plotW - 6, yThresh - 4);

    const stepX = plotW / maxIntervals;
    ctx.textAlign = 'center';
    for (let secAgo = 60; secAgo >= 0; secAgo -= 10) {
        const x = padL + (60 - secAgo) * stepX;
        ctx.strokeStyle = '#1e293b';
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();

        ctx.fillStyle = secAgo === 0 ? '#e2e8f0' : '#64748b';
        ctx.fillText(secAgo === 0 ? 'Зараз' : `-${secAgo}с`, x, h - 6);
    }

    if (chartHistory.length < 1) return;

    const startIdx = (maxIntervals + 1) - chartHistory.length;

    chartHistory.forEach((pt, idx) => {
        if (pt.z > 0.1) {
            const x = padL + (startIdx + idx) * stepX;
            const barH = Math.min(plotH, (pt.z / maxZ) * plotH);
            ctx.fillStyle = pt.z > 3.5 ? 'rgba(239, 68, 68, 0.6)' : 'rgba(234, 179, 8, 0.28)';
            ctx.fillRect(x - 3, padT + plotH - barH, 6, barH);
        }
    });

    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    chartHistory.forEach((pt, idx) => {
        const x = padL + (startIdx + idx) * stepX;
        const y = padT + plotH - (pt.mu / maxPps) * plotH;
        idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    chartHistory.forEach((pt, idx) => {
        const x = padL + (startIdx + idx) * stepX;
        const y = padT + plotH - (pt.pps / maxPps) * plotH;
        idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    if (chartHistory.length === 1) {
        const pt = chartHistory[0];
        const x = padL + startIdx * stepX;
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(x, padT + plotH - (pt.mu / maxPps) * plotH, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(x, padT + plotH - (pt.pps / maxPps) * plotH, 2.5, 0, Math.PI * 2);
        ctx.fill();
    }
}
