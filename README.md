# SyncMe - 毫秒级媒体同步播放服务

SyncMe 是一个支持多设备实时同步播放的媒体服务，可实现毫秒级精度的音视频同步播放。

## 功能特性

- 🎵 **媒体播放**：支持 MP3、WAV、FLAC、M4A、OGG、MP4 等多种媒体格式
- 🎬 **实时同步**：多设备访问时自动同步播放状态（播放/暂停、进度等）
- 📝 **歌词显示**：自动识别并加载同名 LRC 歌词文件
- 🖼️ **封面显示**：自动识别并显示封面图片
- 📤 **文件上传**：支持上传媒体文件到服务器
- 🔗 **房主模式**：通过 URL 参数开启管理员权限

## 快速开始

### Python Flask（推荐）

```bash
# 安装依赖
pip install flask flask-socketio

# 启动服务
python server.py
```

## 访问方式

- **普通播放端**：http://localhost:3000
- **管理端（房主模式）**：http://localhost:3000?admin=true

## 项目结构

```
syncme/
├── server.py          # Python Flask 服务器
├── public/
│   ├── index.html     # 前端页面
│   ├── app.js         # 前端 JavaScript
│   └── style.css      # 前端样式
```

## 技术栈

- **后端**：Python Flask + Flask-SocketIO
- **前端**：HTML5 + JavaScript + CSS3
- **实时通信**：Socket.IO
- **HLS 支持**：hls.js

## 使用说明

1. **启动服务**：运行 `python server.py` 启动服务
2. **访问播放端**：打开浏览器访问 http://localhost:3000
3. **开启房主模式**：访问 http://localhost:3000?admin=true 开启管理权限
4. **上传文件**：在房主模式下点击 UPLOAD 按钮上传媒体文件
5. **同步播放**：其他设备访问相同地址即可同步播放

## License

MIT