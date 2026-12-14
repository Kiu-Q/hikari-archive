<picture>
  <source
    width="100%"
    srcset="./banner.png"
    media="(prefers-color-scheme: dark)"
  />
  <source
    width="100%"
    srcset="./banner.png"
    media="(prefers-color-scheme: light), (prefers-color-scheme: no-preference)"
  />
  <img width="250" src="./banner.png" />
</picture>

<h1 align="center">Hikari Archive</h1>

<p align="center">Inspired by <a href="https://github.com/moeru-ai/airi">Project AIRI</a>, bringing VRM characters to life with interactive AI companions powered by <a href="https://github.com/NousResearch/hermes-agent">Hermes</a> agent integration.</p>

<p align="center">
  [<a href="https://github.com/Kiu-Q/hikari-archive">View on GitHub</a>] [<a href="https://github.com/Kiu-Q/hikari-archive/issues">Report Issues</a>]
</p>

  <p align="center">
    <a href="https://github.com/Kiu-Q/hikari-archive/blob/main/LICENSE"><img src="https://img.shields.io/github/license/Kiu-Q/hikari-archive.svg?style=flat&colorA=080f12&colorB=1fa669"></a>
    <a href="https://github.com/Kiu-Q/hikari-archive"><img src="https://img.shields.io/github/stars/Kiu-Q/hikari-archive.svg?style=flat&colorA=080f12&colorB=1fa669"></a>
  </p>

<p align="center">
  <a href="https://www.electronjs.org/"><img src="https://img.shields.io/badge/Electron-47848F?logo=electron&logoColor=white&labelColor=47848F" alt="Electron"></a>
  <a href="https://vitejs.dev/"><img src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white&labelColor=646CFF" alt="Vite"></a>
  <a href="https://threejs.org/"><img src="https://img.shields.io/badge/Three.js-000000?logo=threedotjs&logoColor=white&labelColor=000000" alt="Three.js"></a>
  <a href="https://pixiv.github.io/three-vrm/"><img src="https://img.shields.io/badge/VRM-FF61B6?logo=pixiv&logoColor=white&labelColor=FF61B6" alt="VRM"></a>
</p>

> Heavily inspired by [Project-AIRI](https://www.youtube.com/@Neurosama)

## Conversation providers

Choose **Settings → Connection → Conversation provider**, then **Save Connection**.

- **oMLX** is the desktop default. The local endpoint is `http://127.0.0.1:8000/v1/chat/completions` with the model alias `Qwen4`. For this exact endpoint the host can read the local oMLX key from `~/.omlx/settings.json`. For other endpoints enter the model and key explicitly. Speech synthesis has its own settings.
- **Codex** uses the installed Codex CLI and its ChatGPT login. Select **Sign in with ChatGPT** if needed. Leave the model blank to use the CLI default. Set `HIKARI_CODEX_BIN` if the CLI is outside PATH and the usual Homebrew locations. Hikari sends the current message, selected images, recent dialogue and saved notes to ChatGPT. Automatic desktop observations, startup greetings and touch reactions use local oMLX.
- **Hermes** sends all requests through the original gateway. In either of the other modes use `/agent check my calendar` for a task or `/chat ...` to force a normal reply. A small set of explicit search and computer requests also routes to Hermes. Tasks use the separate `hikari-tasks` session. Configure the Hermes gateway and token for these requests.

**Character and memory** lets you edit the character, user facts and shared memories. Say `記住我喜歡貓`, or use `/remember ...` and `/relationship ...` to save notes after a successful conversation. Recent dialogue is local to each browser or desktop profile, limited to 12 pairs and 5,000 characters. Only direct conversations enter this history. Attached images are omitted. Use **Clear recent conversations** to reset the dialogue, and edit the notes separately. The character prompt is editable and independent of Hermes.

For private phone access see the [phone setup guide](docs/phone-web.md).

> [!WARNING]
> **This project is heavily vibe-coded**
>
> ### ⚡ HELP NEEDED: Electron App Build Setup
>
> Seeking contributors to configure the production Electron build process.
>
> ---
>
> What does "vibe-coded" mean? It means the code was written based on intuition, vibes, and "it just works" mentality rather than following strict software engineering best practices, comprehensive testing, or thorough documentation.
>
> **Consequences you might encounter:**
> - **Inconsistent code style**: Different parts may have different coding patterns
> - **Limited documentation**: Some features may lack detailed explanations
> - **Mysterious bugs**: Things that break for unclear reasons
> - **"Spaghetti code"**: Complex interdependencies that are hard to untangle
> - **Feature creep**: Features added because they seemed cool at the time
> - **Testing gaps**: Edge cases that weren't properly tested
>
> **But it works!** The core functionality is solid, and the project is usable. Contributions to improve code quality, add tests, and improve documentation are highly welcome!

Have you dreamed about having a 3D virtual character that can interact with you in real-time, displaying emotions, lip-syncing to speech, and playing animations?

Hikari Archive brings virtual characters to life with:
- **VRM 3D Models**: Display and control VRM (Virtual Reality Model) characters
- **Real-time Animations**: 14 pre-built animations including idle states, gestures, and movements
- **Lip Sync**: Synchronize mouth movements with speech (English and Chinese support)
- **Facial Expressions**: Apply expressions like happy, sad, angry, surprised, and more
- **Automatic Systems**: Natural blinking, eye saccade, and random idle animations
- **Touch Interaction**: Click/touch on model to trigger agent responses
- **AI Integration**: Streamed oMLX or Codex dialogue and optional Hermes task execution
- **Cross-Platform**: Runs on Electron desktop and Web browsers with mobile support

> **Developer's Words:**
>
> I discovered Project-AIRI on Threads in February, and as an ACG fan, I really liked it. However, I wanted to make it work with the Hermes agent with more "waifu-like" interaction, so I built this app using AI.
>
> By the way, Hikari, as shown in the banner, is my favorite Blue Archive character (however, due to VRM model license issues, I cannot include its VRM model here).
>
> "Hikari" (ヒカリ) in Japan is now the second fastest Shinkansen, and like this project, we may not be the best project in the companion aspect, but we still want to make the dream come true.
>

## What's So Special About This Project?

> Unlike other VRM viewers, Hikari Archive was built with a focus on real-time AI agent integration and cross-platform compatibility from the ground up.

> [!TIP]
> Worried about performance or compatibility?
>
> Hikari Archive uses modern Web technologies (Three.js, WebGL) optimized for both desktop and mobile devices. The Electron version provides native window management, while the Web version offers remote access capabilities through Tailscale.

Hikari Archive is capable of running on:
- **Desktop**: Native Electron application with window dragging, local file access, and system integration
- **Web/Mobile**: Browser-based version with touch controls, responsive design, and remote access via Tailscale
- **Shared Codebase**: Core logic (VRM rendering, animations, chat) is shared between both versions

> [!NOTE]
>
> We are actively developing Hikari Archive and welcome contributions from the community.
>
> **Interested in contributing? [Open an issue](https://github.com/Kiu-Q/hikari-archive/issues) or [start a discussion](https://github.com/Kiu-Q/hikari-archive/discussions)!**

## Current Progress

Capable of

- [x] Character System
  - [x] VRM model loading and rendering
  - [x] VRM model optimization (Spring Bone physics)
  - [x] VRMA animation support (14 animations)
  - [x] Facial expressions (neutral, happy, sad, angry, surprised, blink)
  - [x] Automatic blinking system
  - [x] Eye saccade (natural eye movement)
  - [ ] Intro message when page loaded
  - [ ] Pose fully controlled by agent
- [x] Animation System
  - [x] Smooth transitions with cross-fade
  - [x] Automatic startup sequence
  - [x] Random idle animations
  - [x] Walk sequences (Electron + Web versions)
  - [ ] Touch and drag animation
  - [ ] More animations
- [x] Communication
  - [x] Lip sync system (English + Chinese)
  - [x] Speaking bubble UI
  - [x] Hermes HTTP integration
  - [x] Conversation history panel
  - [ ] Stream messages to Hermes channels (Telegram, WhatsApp, etc.)
  - [ ] Enhanced lip sync
  - [ ] Video call mode
- [x] Controls & Interface
  - [x] Orbit controls (rotate, zoom, pan)
  - [x] 3-point lighting system
  - [x] Toggle panels (settings, messages, history)
  - [x] Window dragging (Electron)
  - [x] Touch controls (Web/Mobile)
  - [ ] Interact with your screen
  - [x] Cross-Platform
  - [x] Electron desktop application
  - [x] Web browser version
  - [x] Mobile support with Tailscale remote access
  - [x] Shared codebase
  - [x] Web build
  - [ ] Electron app build

## Development

> [!NOTE]
> By default, `npm run dev` will start the development server for the Electron version. If you would like to try the Web version, use `npm run dev:web`.

```shell
npm i
npm run dev
```

### Web/Mobile Version

```shell
npm run dev:web
```

### Building for Production

```shell
# Build Electron app
npm run build

# Build Web app
npm run build:web

# Run built Electron app
npm start

# Serve built Web app and local API
npm run serve:web
```

## Prerequisites

### Required Software
- **Node.js** (v16 or higher) - https://nodejs.org/
- **npm** or **pnpm** - Package manager
- **Git** - For cloning (optional)
- **Hermes Agent Gateway** - https://github.com/NousResearch/hermes-agent
- **Tailscale** (for remote mobile access) - https://tailscale.com/

### System Requirements
- **OS**: Windows 10+, macOS 10.15+, or Linux
- **RAM**: 4GB minimum, 8GB recommended
- **GPU**: WebGL 2.0 compatible
- **Network**: Local network for development, internet for Tailscale remote access

## Installation

### Step 1: Clone Repository

```bash
git clone https://github.com/Kiu-Q/hikari-archive.git
cd hikari-archive
```

### Step 2: Install Dependencies

```bash
npm install
```

This will install:
- Electron (desktop framework)
- Vite (build tool)
- Three.js (3D graphics)
- @pixiv/three-vrm (VRM loader)
- @pixiv/three-vrm-animation (VRMA animation support)
- ws (WebSocket client)

### Step 3: Configure Hermes

Keep Hermes local to this computer at `127.0.0.1:8643`. The phone connects to the Hikari server, which forwards chat requests and keeps the gateway token off the browser. The server reads `HIKARI_HERMES_TOKEN` when set, or `API_SERVER_KEY` from the hikari profile .env file (`~/.hermes/profiles/hikari/.env`) otherwise. Keep the gateway's chat-completions endpoint enabled for Hikari's existing HTTP integration.

See [phone setup](docs/phone-web.md) for private HTTPS access. Do not expose the raw Hermes or TTS ports for the phone.

### Step 4: Start Hermes Gateway

```bash
hermes --profile hikari gateway run
```

## Quick Start

### Option A: Electron Desktop Version (Recommended)

**1. Start Electron Version** (This automatically starts both asset server and Electron app)

```bash
npm run dev
```

**2. Configure Hermes Token**

- Click ⚙️ (top-left) to open settings panel
- Enter your Hermes gateway token
- Click "Save Token"

### Option B: Web/Mobile Version

Follow the [phone setup guide](docs/phone-web.md) to enable Tailscale Serve, then run:

```bash
npm run start:web
```

Open https://your-device.your-tailnet.ts.net on your phone with Tailscale connected. `start:web` builds the app, sets this allowed origin, and prevents idle sleep on macOS. Set `HIKARI_PUBLIC_ORIGIN` to override the address on another host. Hermes and Japanese TTS run on this computer; the phone renders the character and plays its voice. Keep the computer awake and the server running. Phone microphone input is not included yet.

For local development, run `npm run serve:web` and `npm run dev:web` in separate terminals. Web output uses `dist-web`, independently of Electron's `dist` output.

## Usage

### Basic Controls

#### Desktop (Electron)
- **Rotate Camera**: Right-click and drag
- **Resize Avatar**: Scroll wheel scales the avatar and controls, keeping the full model above the message box. The window can shrink to 200×300; controls keep their minimum size once the window reaches 300×450, and displayed text stays at least 12 px.
- **Animation Reactions**: Settings → Motion includes Drag and History panel toggles. Turning them off keeps window dragging and history viewing available while disabling Hikari's corresponding reactions.
- **Voice During Media**: On macOS, Hikari's voice plays at 45% while other media is active and 90% otherwise. Hikari's own audio output is excluded from this check on macOS 14.2 and later.
- **Music Beat Sway**: Enable Settings → Motion → Music beat sway on macOS 14.2 or later. Allow system-audio access if macOS asks. Hikari's spine and chest sway up to 6° to either side with detected bass beats, while the feet stay planted. Tempo is smoothed to avoid jumps from uneven or missed beats. Above 120 BPM, sway runs at quarter speed (four beats between sides); above 60 through 120 BPM, it runs at half speed (two beats); at 60 BPM or below, it takes one beat. Brief audio gaps up to four seconds keep the swing going; longer silence fades it out. The standing idle loop stays frozen during sway and eases back in during replies, touching, dragging, listening, and other animations. Random idle animations still play, with twice the usual spacing while Music beat sway is enabled, then return smoothly to sway. The setting is remembered. Audio is analysed locally in memory; only beat and level measurements reach the renderer, and no audio is saved or uploaded. If access is denied, the Motion panel provides a button to open System Audio Recording settings.
- **Pan Camera**: Middle-click and drag (or Ctrl + right-click)
- **Reset Camera**: Click "Reset Camera" button
- **Drag Window**: Drag from any visible area. The entire window stays within the display's usable area, including hidden controls and panels.
- **Toggle Settings**: Hover over ⚙️ (top-left)
- **Toggle Messages**: Hover over 💬 (bottom-left)
- **Toggle History**: Hover over 📜 (bottom-right)

#### Mobile (Web)
- **Rotate Camera**: Touch and drag
- **Zoom Camera**: Pinch gesture
- **Reset Camera**: Click "Reset Camera" button
- **Toggle Settings**: Tap ⚙️ (top-left)
- **Toggle Messages**: Tap 💬 (bottom-left)
- **Toggle History**: Tap 📜 (bottom-right)

### Animation Controls

#### Manual Animation Selection
1. Click 💬 to open messaging panel
2. Open animation dropdown
3. Select desired animation
4. Animation plays once (except idle_loop)
5. Returns to idle_loop when complete

#### Automatic Animations
- **Startup**: Plays stand up → turn around → idle_loop
- **Random Idle**: Every 20-30 seconds, plays random animation
- **Suspended**: During speaking or user-selected animations

### Lip Sync

#### Speaking Text
1. Click 💬 to open messaging panel
2. Type text in input field
3. Click "Speak" or press Enter
4. Text sent to Hermes agent
5. Agent processes and responds
6. Hikari Archive lip syncs response

#### Supported Languages
- **English**: Word-by-word lip sync
- **Chinese**: Character-by-character lip sync

### Facial Expressions

#### Manual Expression Selection
1. Click 💬 to open messaging panel
2. Open expression dropdown
3. Select expression (neutral, happy, sad, angry, surprised, blink)
4. Expression applied immediately

#### Expression Timing
- Manual expressions persist until changed
- Lip sync expressions override manual during speech
- Returns to manual expression after speech

### Touch Interaction

The VRM character responds to clicks/touches on different body parts:

#### How It Works
- **Click or touch** on the model to trigger interaction
- The system identifies which body part was touched (head, chest, hip, leg)
- Sends touch message to Hermes agent
- With Drag reactions enabled in Electron, window dragging shows the touch-style shy expression. It stays after release and through reply preparation until voice playback begins, when the reply's expression takes over.
- Agent responds with animation, expression, and speech
- Character plays sit animation during agent processing

#### Touch Debouncing
- 200ms cooldown between touches to prevent duplicate clicks
- Additional touch and drag reactions are ignored while an agent reply is queued, being fetched, or playing. They are never replayed later; window dragging remains available.
- Touch messages include body part context for agent response

#### Supported Body Parts
- **Head** - Touching the character's head area
- **Chest** - Touching the upper body
- **Hip** - Touching the lower body
- **Leg** - Touching the character's legs

### Conversation History

#### Viewing History
1. Click 📜 (bottom-right) to open history panel
2. Last 50 messages displayed (newest first)
3. Shows sender, timestamp, and message text

#### Loading More Messages
1. Click "Load More Messages" button at bottom
2. Fetches additional 50 messages from Hermes
3. Messages appended to existing list

## Available Animations

### Idle Animations
| File | Description | Loop |
|------|-------------|------|
| `idle_loop.vrma` | Continuous idle animation | Yes |
| `idle_pantograph.vrma` | Step out and raise both hands beside the cap | No |
| `idle_sit.vrma` | Sit down → sitting loop → stand up (Electron) | Sitting phase |
| `idle_stretch.vrma` | Stretch body and limbs | No |
| `idle_vSign.vrma` | Make V-sign with hand | No |
| `idle_walk.vrma` | Turn → walk horizontally → face forward (Electron) | Walking phase |

### Startup Animations
| File | Description | Loop |
|------|-------------|------|
| `start_1standUp.vrma` | Stand up from sitting position | No |
| `start_2turnAround.vrma` | Turn around to face camera | No |

### Interaction Animations
| File | Description | Loop |
|------|-------------|------|
| `react_*.vrma` | Seven one-shot gestures for conversation, previewable in Motion settings | No |
| `wave_both.vrma` | Wave with both hands | No |
| `wave_left.vrma` | Wave with left hand | No |
| `wave_right.vrma` | Wave with right hand | No |
| `sitWave.vrma` | Sit and wave to greet | No |

## Available Expressions

| Name | Description | Duration |
|------|-------------|----------|
| `neutral` | Default expression | Persistent |
| `happy` | Happy face | Persistent |
| `sad` | Sad face | Persistent |
| `angry` | Angry face | Persistent |
| `surprised` | Surprised face | Persistent |
| `blink` | Single blink | 200ms (auto-reset) |

## WebSocket Protocol

### Client → Hermes Requests

#### Send Message to Agent
```json
{
  "type": "req",
  "id": "msg-1772803015796-g5j3by",
  "method": "agent",
  "params": {
    "message": "Hello, Hikari Archive!",
    "sessionKey": "main",
    "timeout": 10,
    "idempotencyKey": "msg-1772803015796-g5j3by"
  }
}
```

#### Fetch Conversation History
```json
{
  "type": "req",
  "id": "history-1772803015796",
  "method": "chat.history",
  "params": {
    "sessionKey": "main",
    "limit": 50,
    "includeSystem": false,
    "order": "desc"
  }
}
```

### Hermes → Client Responses

#### Chat Message (Final - Complete)
```json
{
  "type": "event",
  "event": "chat",
  "payload": {
    "runId": "msg-1772803015796-g5j3by",
    "sessionKey": "main",
    "seq": 18,
    "state": "final",
    "message": {
      "role": "assistant",
      "content": [
        {
          "type": "text",
          "text": "This message is complete"
        }
      ],
      "timestamp": 1772803019253
    }
  },
  "seq": 22034
}
```

#### Conversation History Response
```json
{
  "type": "history",
  "payload": {
    "messages": [
      {
        "from": "user",
        "text": "Hello!",
        "timestamp": "2026-03-07T03:00:00.000Z"
      },
      {
        "from": "agent",
        "text": "{\"text\":\"Hi!\"}",
        "timestamp": "2026-03-07T03:01:00.000Z"
      }
    ],
    "totalCount": 150,
    "hasMore": true
  }
}
```

## Project Structure

```
hikari-archive/
├── electron/              # Electron-specific files
│   ├── main.js          # Main process (window creation, IPC)
│   ├── preload.js       # Bridge between main and renderer
│   ├── app.js           # Electron app entry point
│   ├── index.html       # Electron HTML
│   └── assets/          # Electron assets (VRM, VRMA, loading.gif)
├── web/                  # Web version files
│   ├── index.html       # Web HTML
│   ├── app.js           # Web app entry point
│   └── assets/          # Web assets (VRM, VRMA, loading.gif)
├── dist/                 # Web build output
├── dist-electron/        # Electron build output
├── index.html            # Root index file
├── package.json          # Dependencies and scripts
└── vite.config.js       # Vite configuration
```

## Troubleshooting

### Issue: WebSocket Connection Failed

**Symptoms:**
- `[ws] WebSocket error: Connection refused`
- `[ws] WebSocket closed`
- Token error in console

**Solutions:**

1. **Check Hermes is running:**
   ```bash
   hermes --profile hikari status
   hermes --profile hikari gateway status
   ```

2. **Verify gateway port:** Should be 8643

3. **Check firewall:** Allow port 8643 through firewall

4. **Verify token:** Check token in settings panel

### Issue: VRM Model Not Loading

**Symptoms:**
- "Error loading VRM model"
- Character not visible

**Solutions:**

1. **Verify file paths:** Check `electron/assets/VRM/` or `web/assets/VRM/` directory

2. **Check browser console:** Look for CORS errors

3. **Verify VRM file format:** Ensure VRM 1.0 format

### Issue: Animations Not Playing

**Solutions:**

1. **Check VRMA files:** Verify files in `electron/assets/VRMA/` or `web/assets/VRMA/`

2. **Test file access:** Try accessing VRMA files directly in browser

3. **Verify VRM compatibility:** Ensure VRM model supports animations

### Issue: Lip Sync Not Working

**Solutions:**

1. **Check VRM morph targets:** Ensure VRM has mouth morph targets

2. **Test with simple text:** Try "Hello world" or "你好"

3. **Verify agent response:** Check Hermes agent is responding

### Issue: Remote Access Not Working

**Solutions:**

1. **Verify Tailscale:**
   ```bash
   tailscale status
   tailscale ip -4
   ```

2. **Check Funnel mode:**
   ```bash
   tailscale funnel list
   ```

3. **Enable Funnel (if not enabled):**
   ```bash
   tailscale funnel 8643
   ```

## Advanced Configuration

### Custom WebSocket URL

The WebSocket URL can be configured via environment variables or in the settings panel within the app.

### Custom VRM Model

Replace the default VRM model:

**For Electron:**
1. **Place VRM file:**
   ```bash
   cp your-model.vrm electron/assets/VRM/sample.vrm
   ```

**For Web:**
1. **Place VRM file:**
   ```bash
   cp your-model.vrm web/assets/VRM/sample.vrm
   ```

2. **Verify compatibility:**
   - VRM 1.0 format
   - Required bone structure
   - Morph targets for expressions

### Custom Animations

Add your own VRMA animations:

**For Electron:**
1. **Place VRMA files:**
   ```bash
   cp your-animation.vrma electron/assets/VRMA/
   ```

**For Web:**
1. **Place VRMA files:**
   ```bash
   cp your-animation.vrma web/assets/VRMA/
   ```

2. **Restart the app** to load new animations

### Custom Loading Screen

Replace the default loading animation:

**For Electron:**
1. **Place your loading GIF:**
   ```bash
   cp your-loading.gif electron/assets/loading.gif
   ```

**For Web:**
1. **Place your loading GIF:**
   ```bash
   cp your-loading.gif web/assets/loading.gif
   ```

2. **Recommended specifications:**
   - GIF format
   - 512x512 to 1080x1080 resolution
   - Loop seamlessly
   - File size under 1MB for fast loading

### Transparent Window (VTuber Overlay)

For VTuber use cases, enable transparent window:

**Edit Electron config (`electron/main.js`):**
```javascript
const win = new BrowserWindow({
  transparent: true,
  frame: false,
  alwaysOnTop: true,
});
```

Note: You'll also need to configure the WebGL renderer to support transparency in the app code.

## Security Best Practices

### Token Management

1. **Never commit tokens to git**
2. **Use environment variables for production**
3. **Rotate tokens regularly**

### Network Security

1. **Enable 2FA on Tailscale account**
2. **Review connected devices regularly**
3. **Use strong gateway tokens**

### Code Security

1. **Sanitize WebSocket messages**
2. **Validate animation file names**
3. **Escape user input in UI**

## Support and Resources

### Documentation
- **Hermes**: https://github.com/NousResearch/hermes-agent
- **Three.js**: https://threejs.org/docs/
- **@pixiv/three-vrm**: https://github.com/pixiv/three-vrm
- **Electron**: https://www.electronjs.org/docs/
- **Vite**: https://vitejs.dev/guide/

## Acknowledgements

- **Three.js** - 3D graphics library
- **@pixiv/three-vrm** - VRM model loader and utilities
- **@pixiv/three-vrm-animation** - VRMA animation support
- **Electron** - Cross-platform desktop framework
- **Vite** - Fast build tool with HMR
- **Hermes** - AI agent gateway
- **pixiv/ChatVRM** - Inspiration for VRM integration
- **josephrocca/ChatVRM-js** - JS conversion/adaptation of ChatVRM

## License

MIT License - See LICENSE file for details

---

**Enjoy using Hikari Archive! 🎭**
