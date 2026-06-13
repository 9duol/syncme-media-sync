import os
import socket
import json
import time
from threading import Lock
from flask import Flask, request, jsonify, send_from_directory
from flask_socketio import SocketIO, emit

# 配置部分
UPLOAD_FOLDER = os.path.abspath(os.path.dirname(__file__))
ALLOWED_EXTENSIONS = {'mp3', 'wav', 'flac', 'm4a', 'ogg', 'mp4', 'lrc', 'jpg', 'jpeg', 'png'}

app = Flask(__name__, static_folder='public', static_url_path='')
app.config['SECRET_KEY'] = 'secret!'
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER

# 允许跨域
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

# 全局播放状态
playback_state = {
    'isPlaying': False,
    'lastTime': 0,
    'serverTimestamp': int(time.time() * 1000),
    'mediaSource': 'video.mp4'  # 默认文件
}
state_lock = Lock()

def get_local_ip():
    try:
        # 获取本机局域网IP
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

def allowed_file(filename):
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

# ----------------- 路由定义 -----------------

@app.route('/')
def index():
    return app.send_static_file('index.html')

# 静态文件托管：访问 /media/xxx 获取当前目录下的文件
@app.route('/media/<path:filename>')
def serve_media(filename):
    return send_from_directory(UPLOAD_FOLDER, filename)

# 元数据 API：读取同名 LRC 和 封面
@app.route('/metadata/<path:filename>')
def get_metadata(filename):
    # 解码 URL
    filename = filename.strip()
    base_name = os.path.splitext(filename)[0]
    
    # 查找 LRC
    lrc_path = os.path.join(UPLOAD_FOLDER, base_name + '.lrc')
    lyrics_content = ""
    if os.path.exists(lrc_path):
        try:
            with open(lrc_path, 'r', encoding='utf-8') as f:
                lyrics_content = f.read()
        except Exception as e:
            print(f"Error reading LRC: {e}")
            # 尝试 GBK
            try:
                with open(lrc_path, 'r', encoding='gbk') as f:
                    lyrics_content = f.read()
            except:
                pass

    # 查找封面 (jpg, jpeg, png)
    cover_url = None
    for ext in ['.jpg', '.jpeg', '.png', '.JPG', '.JPEG', '.PNG']:
        cover_path = os.path.join(UPLOAD_FOLDER, base_name + ext)
        if os.path.exists(cover_path):
            # 返回相对路径
            cover_url = f"/media/{base_name}{ext}"
            break
            
    return jsonify({
        'title': filename,
        'artist': '本地文件',
        'lyrics': lyrics_content,
        'cover': cover_url
    })

# 上传 API
@app.route('/upload', methods=['POST'])
def upload_file():
    if 'mediaFiles' not in request.files and 'mediaFile' not in request.files:
        return jsonify({'error': 'No file part'}), 400
    
    # 支持单个文件和多个文件上传
    if 'mediaFiles' in request.files:
        files = request.files.getlist('mediaFiles')
    else:
        files = [request.files['mediaFile']]
    uploaded_files = []
    audio_file = None

    for file in files:
        if file and allowed_file(file.filename):
            filename = file.filename
            file.save(os.path.join(app.config['UPLOAD_FOLDER'], filename))
            uploaded_files.append(filename)
            
            # 如果是音频/视频文件，更新当前播放源
            ext = filename.rsplit('.', 1)[1].lower()
            if ext in {'mp3', 'wav', 'flac', 'm4a', 'ogg', 'mp4'}:
                audio_file = filename

    if audio_file:
        global playback_state
        with state_lock:
            playback_state['isPlaying'] = False
            playback_state['lastTime'] = 0
            playback_state['serverTimestamp'] = int(time.time() * 1000)
            playback_state['mediaSource'] = audio_file
        
        # 广播更新
        socketio.emit('sync', playback_state)

    return jsonify({'success': True, 'files': uploaded_files})

# ----------------- Socket.IO 事件 -----------------

@socketio.on('connect')
def handle_connect():
    print(f"User connected: {request.sid}")
    emit('sync', playback_state)

@socketio.on('get-server-time')
def handle_get_server_time(client_timestamp):
    emit('server-time', {
        'clientTimestamp': client_timestamp,
        'serverTimestamp': int(time.time() * 1000)
    })

@socketio.on('update-state')
def handle_update_state(new_state):
    global playback_state
    with state_lock:
        # 合并状态
        playback_state.update(new_state)
        playback_state['serverTimestamp'] = int(time.time() * 1000)
    
    # 广播给所有人 (包括发送者，确保完全一致)
    socketio.emit('sync', playback_state)

if __name__ == '__main__':
    local_ip = get_local_ip()
    port = 3000
    print(f"Server starting...")
    print(f"- Local:   http://localhost:{port}")
    print(f"- Network: http://{local_ip}:{port}")
    
    socketio.run(app, host='0.0.0.0', port=port, debug=False)