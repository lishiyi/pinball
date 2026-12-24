import type { UpdateState } from '../game/updateManager';
import { updateManager } from '../game/updateManager';
import type { ViewportMetrics } from '../hooks/useViewportMetrics';
import { zhCN } from '../locales/zh-CN';
import { type AudioStatus, audioEngine, DUNGEON_BGM_TRACKS } from '../platform/audio';

interface M0ChecklistViewProps {
  metrics: ViewportMetrics;
  audioStatus: AudioStatus;
  updateState: UpdateState;
}

export function M0ChecklistView({ metrics, audioStatus, updateState }: M0ChecklistViewProps) {
  return (
    <div className="touch-scroll mx-auto w-full max-w-[460px] flex-1 space-y-3 overflow-y-auto px-3 py-3">
      {/* iOS Safari non-standalone install tip */}
      {!metrics.standalone && (
        <section className="rounded-2xl border-2 border-[#ffbe55]/60 bg-[#3f2a4c]/90 px-3 py-2.5 text-[#fff8ec]">
          <p className="text-xs font-extrabold text-[#ffbe55]">📱 {zhCN.iosInstall.title}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#f7ebd4]/90">
            {zhCN.iosInstall.body}
          </p>
        </section>
      )}

      {/* Web Audio Unlock & Synthesizer Verification Card */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold">🎵 {zhCN.m0.audioSectionTitle}</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
              audioStatus.unlocked
                ? 'bg-[#5bd1a4]/30 text-[#195941]'
                : 'bg-[#ff7b6b]/25 text-[#8a251b]'
            }`}
          >
            {audioStatus.state}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-[#462c49]/80">{zhCN.m0.audioHint}</p>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void audioEngine.unlock('button')}
            className={`sticker-btn px-2.5 py-2 text-xs font-extrabold ${
              audioStatus.unlocked ? 'bg-[#5bd1a4] text-[#23152a]' : 'bg-[#ffbe55] text-[#23152a]'
            }`}
          >
            {audioStatus.unlocked ? `✅ ${zhCN.m0.btnUnlocked}` : `🔓 ${zhCN.m0.btnUnlock}`}
          </button>
          <button
            type="button"
            onClick={() => void audioEngine.togglePreviewBgm()}
            className={`sticker-btn px-2.5 py-2 text-xs font-extrabold ${
              audioStatus.bgmPlaying ? 'bg-[#ff7b6b] text-white' : 'bg-[#b58cff] text-[#23152a]'
            }`}
          >
            {audioStatus.bgmPlaying ? `⏹ ${zhCN.m0.btnBgmOn}` : `🎶 ${zhCN.m0.btnBgmOff}`}
          </button>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {DUNGEON_BGM_TRACKS.map((track) => {
            const playing = audioStatus.bgmPlaying && audioStatus.bgmTheme === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => void audioEngine.previewBgm(track.id)}
                className={`sticker-btn px-1.5 py-1.5 text-[10px] font-extrabold ${
                  playing ? 'bg-[#ffbe55] text-[#23152a]' : 'bg-[#f7ebd4] text-[#462c49]'
                }`}
              >
                {playing ? '⏹ ' : '🎵 '}台{track.tableNumber}
              </button>
            );
          })}
        </div>

        <div className="mt-2 grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => audioEngine.playBumperPop()}
            className="sticker-btn bg-[#ffe0d6] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
          >
            🍄 {zhCN.m0.btnBumper}
          </button>
          <button
            type="button"
            onClick={() => audioEngine.playFlipperClick()}
            className="sticker-btn bg-[#e9ddff] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
          >
            🏓 {zhCN.m0.btnFlipper}
          </button>
          <button
            type="button"
            onClick={() => audioEngine.playCoinChime()}
            className="sticker-btn bg-[#fff0b8] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
          >
            ⭐ {zhCN.m0.btnCoin}
          </button>
          <button
            type="button"
            onClick={() => audioEngine.playCaptureHeart()}
            className="sticker-btn bg-[#ffd9ec] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
          >
            💖 {zhCN.m0.btnCapture}
          </button>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#462c49]/75">
          <span>audioSession: {audioStatus.audioSessionType}</span>
          <span>采样率: {audioStatus.sampleRate ? `${audioStatus.sampleRate}Hz` : '--'}</span>
          <span>最近事件: {audioStatus.lastEvent}</span>
        </div>
      </section>

      {/* PWA, Safe Area & Incremental Update Diagnostics Card */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold">🛡️ {zhCN.m0.envSectionTitle}</h2>
          <button
            type="button"
            disabled={updateState.checking}
            onClick={() => void updateManager.checkForUpdate(true)}
            className="sticker-btn bg-[#f7ebd4] px-2 py-1 text-[10px] font-extrabold text-[#462c49] disabled:opacity-60"
          >
            {updateState.checking ? zhCN.update.checking : zhCN.update.checkNow}
          </button>
        </div>

        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
          <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
            <dt className="opacity-75">运行模式</dt>
            <dd className="font-extrabold">{metrics.standalone ? '主屏幕全屏' : '浏览器模式'}</dd>
          </div>
          <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
            <dt className="opacity-75">视口 / DPR</dt>
            <dd className="font-extrabold">
              {metrics.width}×{metrics.height} @{metrics.dpr}x
            </dd>
          </div>
          <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
            <dt className="opacity-75">顶部/底部安全区</dt>
            <dd className="font-extrabold">
              {metrics.safeTop}px / {metrics.safeBottom}px
            </dd>
          </div>
          <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
            <dt className="opacity-75">持久化存储</dt>
            <dd className="font-extrabold">
              {updateState.storagePersisted === null
                ? '检测中'
                : updateState.storagePersisted
                  ? '已授权'
                  : '默认配额'}
            </dd>
          </div>
          <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
            <dt className="opacity-75">SW 状态</dt>
            <dd className="font-extrabold">
              {updateState.swControlling
                ? '控制中'
                : updateState.swRegistered
                  ? '已注册'
                  : '未启用'}
            </dd>
          </div>
          <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
            <dt className="opacity-75">Build ID</dt>
            <dd className="truncate font-mono text-[10px] font-bold">
              {updateState.currentBuildId ?? 'dev'}
            </dd>
          </div>
        </dl>

        {(updateState.lastPruneSummary || updateState.lastCheckedAt) && (
          <p className="mt-2 text-[10px] text-[#462c49]/75">
            {updateState.lastCheckedAt ? `上次检查 ${updateState.lastCheckedAt}` : ''}
            {updateState.lastPruneSummary ? ` · ${updateState.lastPruneSummary}` : ''}
          </p>
        )}
      </section>
    </div>
  );
}
