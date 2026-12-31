import type { UpdateState } from '../game/updateManager';
import { updateManager } from '../game/updateManager';
import type { ViewportMetrics } from '../hooks/useViewportMetrics';
import { zhCN } from '../locales/zh-CN';
import { type AudioStatus, audioEngine, DUNGEON_BGM_META } from '../platform/audio';
import { GameIcon } from './GameIcon';

interface M0ChecklistViewProps {
  metrics: ViewportMetrics;
  audioStatus: AudioStatus;
  updateState: UpdateState;
}

export function M0ChecklistView({ metrics, audioStatus, updateState }: M0ChecklistViewProps) {
  return (
    <div className="touch-scroll mx-auto w-full max-w-[460px] flex-1 space-y-3 overflow-y-auto px-3 py-3">
      {!metrics.standalone && (
        <section className="cabinet-panel-gold px-3 py-2.5 text-[#fff5e4]">
          <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ffe394]">
            <GameIcon name="phone" size={14} />
            <span>{zhCN.iosInstall.title}</span>
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#e8d8be]/90">
            {zhCN.iosInstall.body}
          </p>
        </section>
      )}

      {/* Web Audio Unlock & Synthesizer Verification Card */}
      <section className="cabinet-panel p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ffe5a3]">
            <GameIcon name="music" size={14} />
            <span>{zhCN.m0.audioSectionTitle}</span>
          </h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
              audioStatus.unlocked
                ? 'bg-[#5bd1a4]/22 text-[#9ff0d1]'
                : 'bg-[#ff7b6b]/22 text-[#ffb4ab]'
            }`}
          >
            {audioStatus.state}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-[#e8d8be]/80">{zhCN.m0.audioHint}</p>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void audioEngine.unlock('button')}
            className={`arcade-btn inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-extrabold ${
              audioStatus.unlocked ? 'arcade-btn-emerald' : 'arcade-btn-brass'
            }`}
          >
            <GameIcon name={audioStatus.unlocked ? 'check' : 'lock'} size={13} />
            <span>{audioStatus.unlocked ? zhCN.m0.btnUnlocked : zhCN.m0.btnUnlock}</span>
          </button>
          <button
            type="button"
            onClick={() => void audioEngine.togglePreviewBgm()}
            className={`arcade-btn inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-extrabold ${
              audioStatus.bgmPlaying ? 'arcade-btn-crimson' : 'arcade-btn-amethyst'
            }`}
          >
            <GameIcon name={audioStatus.bgmPlaying ? 'stop' : 'music'} size={13} />
            <span>{audioStatus.bgmPlaying ? zhCN.m0.btnBgmOn : zhCN.m0.btnBgmOff}</span>
          </button>
        </div>

        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {DUNGEON_BGM_META.map((track) => {
            const playing = audioStatus.bgmPlaying && audioStatus.bgmTheme === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => void audioEngine.previewBgm(track.id)}
                className={`arcade-btn inline-flex items-center justify-center gap-1 px-1.5 py-1.5 text-[10px] font-extrabold ${
                  playing ? 'arcade-btn-brass' : 'arcade-btn-plum'
                }`}
              >
                <GameIcon name={playing ? 'stop' : 'music'} size={11} />
                <span>台{track.tableNumber}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-2 grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => audioEngine.playBumperPop()}
            className="arcade-btn arcade-btn-plum inline-flex items-center justify-center gap-1 px-1 py-1.5 text-[10.5px] font-extrabold"
          >
            <GameIcon name="mushroom" size={12} />
            <span>{zhCN.m0.btnBumper}</span>
          </button>
          <button
            type="button"
            onClick={() => audioEngine.playFlipperClick()}
            className="arcade-btn arcade-btn-plum inline-flex items-center justify-center gap-1 px-1 py-1.5 text-[10.5px] font-extrabold"
          >
            <GameIcon name="joystick" size={12} />
            <span>{zhCN.m0.btnFlipper}</span>
          </button>
          <button
            type="button"
            onClick={() => audioEngine.playCoinChime()}
            className="arcade-btn arcade-btn-plum inline-flex items-center justify-center gap-1 px-1 py-1.5 text-[10.5px] font-extrabold"
          >
            <GameIcon name="starCoin" size={12} />
            <span>{zhCN.m0.btnCoin}</span>
          </button>
          <button
            type="button"
            onClick={() => audioEngine.playCaptureHeart()}
            className="arcade-btn arcade-btn-plum inline-flex items-center justify-center gap-1 px-1 py-1.5 text-[10.5px] font-extrabold"
          >
            <GameIcon name="captureHeart" size={12} />
            <span>{zhCN.m0.btnCapture}</span>
          </button>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#e8d8be]/70">
          <span>audioSession: {audioStatus.audioSessionType}</span>
          <span>采样率: {audioStatus.sampleRate ? `${audioStatus.sampleRate}Hz` : '--'}</span>
          <span>最近事件: {audioStatus.lastEvent}</span>
        </div>
      </section>

      {/* PWA, Safe Area & Incremental Update Diagnostics Card */}
      <section className="cabinet-panel p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ffe5a3]">
            <GameIcon name="shield" size={14} />
            <span>{zhCN.m0.envSectionTitle}</span>
          </h2>
          <button
            type="button"
            disabled={updateState.checking}
            onClick={() => void updateManager.checkForUpdate(true)}
            className="arcade-btn arcade-btn-plum px-2.5 py-1 text-[10px] font-extrabold disabled:opacity-60"
          >
            {updateState.checking ? zhCN.update.checking : zhCN.update.checkNow}
          </button>
        </div>

        <dl className="mt-2 grid grid-cols-2 gap-x-2.5 gap-y-1.5 text-[11px]">
          <div className="cabinet-well flex justify-between px-2 py-1.5">
            <dt className="text-[#e8d8be]/70">运行模式</dt>
            <dd className="font-extrabold text-[#fff5e4]">
              {metrics.standalone ? '主屏幕全屏' : '浏览器模式'}
            </dd>
          </div>
          <div className="cabinet-well flex justify-between px-2 py-1.5">
            <dt className="text-[#e8d8be]/70">视口 / DPR</dt>
            <dd className="font-extrabold text-[#fff5e4]">
              {metrics.width}×{metrics.height} @{metrics.dpr}x
            </dd>
          </div>
          <div className="cabinet-well flex justify-between px-2 py-1.5">
            <dt className="text-[#e8d8be]/70">安全区</dt>
            <dd className="font-extrabold text-[#fff5e4]">
              {metrics.safeTop}px / {metrics.safeBottom}px
            </dd>
          </div>
          <div className="cabinet-well flex justify-between px-2 py-1.5">
            <dt className="text-[#e8d8be]/70">持久化存储</dt>
            <dd className="font-extrabold text-[#fff5e4]">
              {updateState.storagePersisted === null
                ? '检测中'
                : updateState.storagePersisted
                  ? '已授权'
                  : '默认配额'}
            </dd>
          </div>
          <div className="cabinet-well flex justify-between px-2 py-1.5">
            <dt className="text-[#e8d8be]/70">SW 状态</dt>
            <dd className="font-extrabold text-[#fff5e4]">
              {updateState.swControlling
                ? '控制中'
                : updateState.swRegistered
                  ? '已注册'
                  : '未启用'}
            </dd>
          </div>
          <div className="cabinet-well flex justify-between px-2 py-1.5">
            <dt className="text-[#e8d8be]/70">Build ID</dt>
            <dd className="truncate font-mono text-[10px] font-bold text-[#ffe394]">
              {updateState.currentBuildId ?? 'dev'}
            </dd>
          </div>
        </dl>

        {(updateState.lastPruneSummary || updateState.lastCheckedAt) && (
          <p className="mt-2 text-[10px] text-[#e8d8be]/70">
            {updateState.lastCheckedAt ? `上次检查 ${updateState.lastCheckedAt}` : ''}
            {updateState.lastPruneSummary ? ` · ${updateState.lastPruneSummary}` : ''}
          </p>
        )}
      </section>
    </div>
  );
}
