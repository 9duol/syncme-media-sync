const socket = io();

// DOM Elements
const video = document.getElementById('mediaPlayer');
const startBtn = document.getElementById('startBtn');
const playOverlay = document.getElementById('playOverlay');
const adminControls = document.getElementById('adminControls');
const adminToggleBtn = document.getElementById('adminToggleBtn');
const progressBar = document.getElementById('progressBar');
const currentTimeText = document.getElementById('currentTime');
const durationText = document.getElementById('duration');
const statusText = document.getElementById('status');
const offsetText = document.getElementById('offsetVal');
const driftText = document.getElementById('driftVal');
const fileNameText = document.getElementById('fileName');
const audioDetails = document.getElementById('audioDetails');
const albumCover = document.getElementById('albumCover');
const songTitle = document.getElementById('songTitle');
const songArtist = document.getElementById('songArtist');
const lyricsContainer = document.getElementById('lyricsContainer');
const lyricsScrollArea = document.getElementById('lyricsText');
const mediaListContainer = document.getElementById('mediaList');
const localIpHint = document.getElementById('localIp');

let timeOffset = 0;
let isAdmin = window.location.search.includes('admin=true');
let currentPlaybackState = null;
let isSeeking = false;
let currentLyrics = []; 
let activeLyricIndex = -1;
let hlsInstance = null;

// 显示服务器 IP
localIpHint.innerText = `局域网访问: http://${window.location.host}?admin=true 开启房主模式`;

// 时钟同步
async function syncClock() {
    statusText.innerText = '同步网络中...';
    let offsets = [];
    for (let i = 0; i < 5; i++) {
        const clientSend = Date.now();
        const res = await new Promise(resolve => {
            socket.emit('get-server-time', clientSend);
            socket.once('server-time', resolve);
        });
        const clientRecv = Date.now();
        const latency = (clientRecv - clientSend) / 2;
        offsets.push(res.serverTimestamp - (clientSend + latency));
        await new Promise(r => setTimeout(r, 150));
    }
    timeOffset = offsets.reduce((a, b) => a + b) / offsets.length;
    offsetText.innerText = Math.round(timeOffset) + 'ms';
    statusText.innerText = '实时同步 (Active)';
    statusText.style.borderColor = 'rgba(74, 222, 128, 0.5)';
    statusText.style.background = 'rgba(74, 222, 128, 0.15)';
}

function getServerTime() {
    return Date.now() + timeOffset;
}

if (isAdmin) adminControls.style.display = 'flex';

startBtn.addEventListener('click', () => {
    video.muted = false;
    playOverlay.style.opacity = '0';
    setTimeout(() => playOverlay.style.display = 'none', 300);
    if (currentPlaybackState) applySync(currentPlaybackState);
});

// Socket 广播接收处理
socket.on('sync', (state) => {
    const isSourceChanged = !currentPlaybackState || currentPlaybackState.mediaSource !== state.mediaSource;
    currentPlaybackState = state;

    if (isSourceChanged) {
        if (fileNameText) fileNameText.innerText = state.mediaSource;
        updateMetadata(state.mediaSource);

        if (hlsInstance) {
            hlsInstance.destroy();
            hlsInstance = null;
        }
    }

    if (playOverlay.style.display === 'none') {
        applySync(state);
    }
});

function applySync(state) {
    const now = getServerTime();
    const elapsed = (now - state.serverTimestamp) / 1000;
    const targetTime = state.isPlaying ? state.lastTime + elapsed : state.lastTime;

    if (state.isPlaying && video.paused) {
        const playPromise = video.play();
        if (playPromise !== undefined) {
             playPromise.catch(() => console.log('Waiting UI interaction'));
        }
        albumCover.classList.add('is-playing');
    } else if (!state.isPlaying && !video.paused) {
        video.pause();
        albumCover.classList.remove('is-playing');
    }

    const drift = Math.abs(video.currentTime - targetTime);
    driftText.innerText = Math.round(drift * 1000) + 'ms';

    if (drift > 0.15 || (!state.isPlaying && drift > 0.05)) {
        video.currentTime = targetTime;
    }
    
    adminToggleBtn.innerText = state.isPlaying ? '⏸' : '▶';
}

// 房主模式操作
if (isAdmin) {
    adminToggleBtn.addEventListener('click', () => {
        const isPlaying = video.paused;
        socket.emit('update-state', {
            isPlaying: isPlaying,
            lastTime: video.currentTime
        });
    });

    progressBar.addEventListener('input', () => isSeeking = true);
    progressBar.addEventListener('change', () => {
        isSeeking = false;
        socket.emit('update-state', {
            lastTime: (progressBar.value / 100) * video.duration
        });
    });

    const mediaUpload = document.getElementById('mediaUpload');
    const uploadStatus = document.getElementById('uploadStatus');
    mediaUpload.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const formData = new FormData();
        formData.append('mediaFile', file);
        uploadStatus.innerText = '正在分发...';
        try {
            const response = await fetch('/upload', { method: 'POST', body: formData });
            const result = await response.json();
            if (result.success) {
                uploadStatus.innerText = '上传成功，各端已同步';
                setTimeout(() => uploadStatus.innerText = '', 3000);
            }
        } catch (err) {
            uploadStatus.innerText = '上传失败';
        }
    });
}

// UI 更新
function formatTime(s) {
    const min = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

setInterval(() => {
    if (video.duration && !isSeeking) {
        const progress = (video.currentTime / video.duration) * 100;
        progressBar.value = progress;
        currentTimeText.innerText = formatTime(video.currentTime);
        durationText.innerText = formatTime(video.duration);
    }

    // 同步速率修正
    if (!video.paused && currentPlaybackState && currentPlaybackState.isPlaying && !isAdmin) {
        if (video.readyState < 3) return;

        const now = getServerTime();
        const elapsed = (now - currentPlaybackState.serverTimestamp) / 1000;
        const targetTime = currentPlaybackState.lastTime + elapsed;
        const drift = video.currentTime - targetTime;
        const absDrift = Math.abs(drift);

        driftText.innerText = Math.round(absDrift * 1000) + 'ms';

        if (absDrift > 3.0) {
            video.currentTime = targetTime;
            video.playbackRate = 1.0;
        } else if (absDrift > 0.02) {
            let compensation = drift * -0.25; 
            if (compensation > 0.25) compensation = 0.25;
            if (compensation < -0.25) compensation = -0.25;
            if (absDrift < 0.15) {
                if (compensation > 0.05) compensation = 0.05;
                if (compensation < -0.05) compensation = -0.05;
            }
            video.playbackRate = 1.0 + compensation;
        } else {
            video.playbackRate = 1.0;
        }
    } else {
        video.playbackRate = 1.0;
    }
}, 100);

// 元数据加载
async function updateMetadata(filename) {
    const isAudio = filename.match(/\.(mp3|wav|flac|m4a|ogg)$/i);

    if (isAudio) {
        video.style.opacity = '0';
        audioDetails.style.display = 'flex';
        lyricsContainer.style.display = 'block';
    } else {
        video.style.opacity = '1';
        audioDetails.style.display = 'none';
        lyricsContainer.style.display = 'none';
    }

    try {
        const response = await fetch(`/metadata/${encodeURIComponent(filename)}`);
        if (!response.ok) throw new Error();
        const data = await response.json();

        const defaultCover = 'https://images.unsplash.com/photo-1614149162883-504ce4d13909?w=400&h=400&fit=crop';
        albumCover.src = data.cover || defaultCover;

        if (songTitle) songTitle.innerText = data.title || filename;
        if (songArtist) songArtist.innerText = data.artist || '本地音源';

        lyricsScrollArea.innerHTML = '';
        activeLyricIndex = -1;
        if (data.lyrics) {
            currentLyrics = parseLRC(data.lyrics);
            if (currentLyrics.length > 0) {
                currentLyrics.forEach(line => {
                    const el = document.createElement('div');
                    el.className = 'lyric-line';
                    el.innerText = line.text;
                    lyricsScrollArea.appendChild(el);
                });
            } else {
                const el = document.createElement('div');
                el.className = 'lyric-line';
                el.innerText = data.lyrics;
                lyricsScrollArea.appendChild(el);
            }
        } else {
            currentLyrics = [];
            lyricsScrollArea.innerHTML = '<div class="lyric-line">暂无滚动歌词</div>';
        }

    } catch (err) {
        songTitle.innerText = filename;
        lyricsScrollArea.innerHTML = '';
    }
}

// LRC 解析工具
function parseLRC(lrcString) {
    const lines = lrcString.split('\n');
    const result = [];
    const timeExp = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/;
    for (const line of lines) {
        const match = timeExp.exec(line);
        if (match) {
            const min = parseInt(match[1]);
            const sec = parseInt(match[2]);
            const ms = parseInt(match[3]);
            const time = min * 60 + sec + ms / (match[3].length === 3 ? 1000 : 100);
            const text = line.replace(timeExp, '').replace(/\[.*?\]/g, '').trim();
            if (text) result.push({ time, text });
        }
    }
    return result.sort((a, b) => a.time - b.time);
}

// 开始
syncClock();