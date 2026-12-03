# 摄像头 HLS 接入说明

## 1. 目标链路

推荐保持摄像头现有上行方式不变，只在服务器增加 HLS 输出：

```text
摄像头单片机
  └─ JPEG/MJPEG 或 H.264 上行
       └─ 摄像头服务器（8090）
            └─ FFmpeg 转码或重新封装
                 ├─ room-1.m3u8
                 └─ seg_000001.ts、seg_000002.ts……
                      └─ 微信小程序 <video>
```

小程序已经按以下地址读取视频：

```text
GET /api/live/room-1.m3u8?token=<PLAY_TOKEN>
```

播放列表已接入联调服务。出现长时间等待时，按第 6 节核对请求耗时、设备帧序号和转码状态。

## 2. 单片机端

### 推荐方案：保留当前 JPEG/MJPEG 上行

如果摄像头当前已经能稳定把画面传到服务器，则单片机端不需要为了 HLS 改动。HLS 分片和 H.264 编码应由服务器完成，不建议放在资源有限的单片机上。

对于 ESP32-CAM 一类只支持 JPEG 的设备，推荐参数：

- 数据：JPEG 二进制帧，不要转换为 Base64 或 JSON。
- 分辨率：优先 640×480，网络和服务器性能充足时再提高。
- 帧率：8～12 FPS。
- JPEG 质量：约 60～75%。
- 传输：局域网可由服务器持续拉取 HTTP MJPEG；设备需要主动连接公网服务器时，可使用长连接 WebSocket/WSS，每条二进制消息发送一张完整 JPEG。
- 每帧至少携带：设备编号、帧序号、采集时间戳、JPEG 长度。
- 鉴权：连接时通过设备 Token 鉴权，不要把 Token 写进每帧 JSON。

不推荐通过 UDP 直接发送大 JPEG，因为任意一个分片丢失都可能破坏整帧；除非另外实现分片编号、重传或纠错。

### 可选方案：单片机具备 H.264 硬件编码

如果硬件本身能输出 H.264，建议发送 H.264 Annex-B，并使用 RTSP、RTMP 或 SRT 等长连接协议。服务器随后可以直接重新封装为 HLS，通常不需要再次编码。

编码参数建议：

- H.264 Baseline/Main Profile，像素格式 YUV420P。
- GOP（关键帧间隔）约 1 秒，例如 10 FPS 时每 10 帧一个 IDR。
- 不使用 B 帧或尽量减少 B 帧，以降低延迟。

## 3. 后端服务器

### 方案 A：输入为现有 MJPEG

服务器从当前 MJPEG 流读取 JPEG 帧，转成 H.264 后输出 HLS：

```bash
ffmpeg -hide_banner -loglevel warning \
  -fflags nobuffer -flags low_delay -use_wallclock_as_timestamps 1 \
  -i "http://127.0.0.1:8090/api/cameras/room-1/mjpeg?token=<INTERNAL_TOKEN>" \
  -an -vf "fps=10,scale=640:-2" \
  -c:v libx264 -preset veryfast -tune zerolatency \
  -profile:v baseline -level 3.1 -pix_fmt yuv420p \
  -b:v 650k -maxrate 850k -bufsize 1300k \
  -g 10 -keyint_min 10 -sc_threshold 0 -bf 0 \
  -f hls -hls_time 1 -hls_list_size 4 -hls_delete_threshold 2 \
  -hls_start_number_source epoch \
  -hls_flags delete_segments+omit_endlist+independent_segments+program_date_time+temp_file \
  -hls_segment_filename "/var/lib/camera-hls/room-1/seg_%06d.ts" \
  "/var/lib/camera-hls/room-1/index.m3u8"
```

如果 FFmpeg 不能自动识别 multipart MJPEG，可在输入前增加 `-f mpjpeg`。

### 方案 B：输入 FLV 内部已经是 H.264

先使用 `ffprobe` 确认 FLV 的视频编码。如果是 H.264，可尝试直接重新封装：

```bash
ffmpeg -hide_banner -loglevel warning \
  -i "http://127.0.0.1:8090/api/live/room-1.flv?token=<INTERNAL_TOKEN>" \
  -map 0:v:0 -an -c:v copy \
  -f hls -hls_time 1 -hls_list_size 4 -hls_delete_threshold 2 \
  -hls_flags delete_segments+omit_endlist+independent_segments+program_date_time \
  -hls_segment_filename "/var/lib/camera-hls/room-1/seg_%06d.ts" \
  "/var/lib/camera-hls/room-1/index.m3u8"
```

直接封装要求源视频约每秒产生一个关键帧。若关键帧间隔过长、FLV 不是 H.264，或者生成的 HLS 分片时长明显超过 1 秒，则改用方案 A 的 H.264 转码参数。

### HTTP 接口与响应头

后端需要提供：

```text
GET /api/live/room-1.m3u8?token=<PLAY_TOKEN>
GET /api/live/room-1/seg_000001.ts?token=<PLAY_TOKEN>
```

建议响应头：

```text
.m3u8  Content-Type: application/vnd.apple.mpegurl
.ts    Content-Type: video/mp2t
.m3u8  Cache-Control: no-cache, no-store, must-revalidate
.ts    Cache-Control: private, max-age=5
```

重要：HLS 播放器请求分片时，不保证自动把 m3u8 地址中的查询参数复制到分片地址。后端返回播放列表时，应把 Token 写入每一个分片 URI，或者签发一个带随机路径的短期播放会话。例如：

```m3u8
#EXTM3U
#EXT-X-TARGETDURATION:1
#EXTINF:1.0,
seg_000123.ts?token=<PLAY_TOKEN>
```

开发版在摄像头页填写硬件使用的摄像头编号和观看令牌。小程序按编号构造播放地址，分片地址由服务端在播放列表中提供。正式环境应通过业务接口签发短期播放 URL。

### 服务管理

- 每个在线摄像头维护一个 FFmpeg 进程，进程异常退出时自动拉起。
- 摄像头离线时结束转码并删除过期分片。
- 分别配置直播清单窗口和过期分片清理周期，给已拿到旧清单的播放器留出下载时间。
- m3u8 中不要输出 `#EXT-X-ENDLIST`，否则播放器会认为这是点播文件。
- 可由 Spring Boot 负责鉴权和状态管理，由 Nginx 直接发送 m3u8/TS 文件以降低 Java 服务压力。
- 标准 HLS 通常会产生约 3～6 秒延迟，这是换取无需 `live-player` 权限和更流畅画面的代价。

## 4. 语音与云台无需合并进 HLS

当前项目的两条控制链可以继续独立工作：

- 云台通过 `POST /api/cameras/room-1/servo/command` 下发 `target_angle`。小程序按当前设备的水平限位将目标限制在 -40° 至 +40°。通过 `GET /api/cameras/room-1/servo/status` 读取设备回报。两个请求均使用控制令牌作为 `X-Stream-Token` 请求头。
- HTTP 语音服务使用独立的 8010 端口，语音联调取决于服务端配置。

HLS 当前只传视频即可。除非以后需要监听摄像头环境声音，否则单片机不需要增加音频采集与 AAC 编码。

## 5. 联调验收

1. 请求 m3u8 返回 HTTP 200，内容以 `#EXTM3U` 开头。
2. m3u8 持续更新，且没有 `#EXT-X-ENDLIST`。
3. 列表中的每个 TS 地址均能返回 HTTP 200 和 `video/mp2t`。
4. 每个分片约 1 秒，并从关键帧开始。
5. 连续播放 10 分钟，服务器磁盘中的旧分片会被清理。
6. 在小程序摄像头页分别检查帧序号、快照和 HLS 播放。启动播放后断网 10 秒，恢复网络后应自动续播。保持页面在前台，模拟服务不可用超过 30 秒，再恢复服务，确认仍会重连。暂停或离开页面后检查定时重连已停止。
7. 下发云台目标角度，再查看设备上报的实际角度和原因。接口尚无回报时，页面显示“等待设备回报”。

## 6. 后端处理播放列表间歇性超时

1. 对照北京时间 12 月 3 日 22:45:38–22:46:00 的请求。该时段 `room-1` 帧序号在增长，状态接口约 50 毫秒返回，但一次 `/api/live/room-1.m3u8` 请求约 21 秒后超时。网关与应用共用请求 ID，记录路径、摄像头编号、HTTP 状态、总耗时、上游连接耗时和上游首包耗时。日志仅记录路径，省略令牌及查询字符串。网关无记录时查连接和转发，应用收到请求后才变慢时查 HLS 处理及文件读取。
2. 每个摄像头由后台任务管理一个转码进程。收到有效上行帧后启动，退出后退避重启。播放接口完成鉴权后直接读取最近发布且仍有效的 m3u8。清单未就绪或已过期时快速返回 `503`，可附 `Retry-After: 2` 和便于联调区分的原因，例如 `hls_warming_up`。等待 FFmpeg 或生成首个分片的操作放在后台任务中。
3. 等分片写完后再发布引用它的清单。用临时文件及同文件系统内的原子替换发布 m3u8。分片移出清单后，至少再保留该分片时长加上曾引用它的最长清单时长。清单就绪标志应同时反映上行帧与清单的更新时间。[HLS RFC 8216 第 6.2 节](https://www.rfc-editor.org/rfc/rfc8216.html#section-6.2)
4. 以正常播放、转码重启和上行中断三种场景验收。建议将已就绪清单的响应目标定为 P95 小于 500 毫秒，未就绪时在 2 秒内返回明确状态。对应分片应可下载，服务恢复后小程序应自行续播。单独观察 m3u8 的超时和 `5xx`、最新 JPEG 帧的间隔、最新分片的时间及 FFmpeg 重启次数。
