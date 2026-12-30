import { useEffect, useRef, useState } from 'react';
import { type TableNumber, TOTAL_TABLES } from '../../data/biomes';
import { COLLECTIBLE_CREATURE_IDS } from '../../data/creatures';
import type { CameraMode } from '../../engine/cameraController';
import type { ControlMode } from '../../engine/tableSimulation';
import { decodeSaveCode, encodeSaveCode } from '../../game/saveCodec';
import type { SaveData } from '../../game/saveMigrations';
import { type UpdateState, updateManager } from '../../game/updateManager';
import { zhCN } from '../../locales/zh-CN';
import { ALL_BGM_META, type AudioStatus, audioEngine, getBgmTrackMeta } from '../../platform/audio';
import {
  CAMERA_MODE_OPTIONS,
  copyTextToClipboard,
  useDelayedConfirm,
  useModalEscape,
} from '../uiUtils';

const DEBUG_TRIGGER_TAPS = 5;
const DEBUG_TRIGGER_WINDOW_MS = 2500;
const DEBUG_STANDARD_TABLES: readonly TableNumber[] = [1, 2, 3, 4];

export interface SettingsModalProps {
  save: SaveData | null;
  audioStatus: AudioStatus;
  updateState: UpdateState;
  controlMode: ControlMode;
  cameraMode: CameraMode;
  showPerfOverlay: boolean;
  debugEnabled: boolean;
  localDebugMode: boolean;
  debugQueryForced?: boolean;
  onToggleControlMode: () => void;
  onSelectCameraMode: (mode: CameraMode) => void;
  onTogglePerfOverlay: () => void;
  onToggleDebugMode: () => void;
  onDebugJumpTable: (tableNumber: TableNumber) => void;
  onDebugJumpSecretChoice: () => void;
  onImportSave: (imported: SaveData) => void;
  onResetSave: () => void;
  onOpenChecklist: () => void;
  onClose: () => void;
}

export default function SettingsModal({
  save,
  audioStatus,
  updateState,
  controlMode,
  cameraMode,
  showPerfOverlay,
  debugEnabled,
  localDebugMode,
  debugQueryForced = false,
  onToggleControlMode,
  onSelectCameraMode,
  onTogglePerfOverlay,
  onToggleDebugMode,
  onDebugJumpTable,
  onDebugJumpSecretChoice,
  onImportSave,
  onResetSave,
  onOpenChecklist,
  onClose,
}: SettingsModalProps) {
  useModalEscape(onClose);
  const [exportCode, setExportCode] = useState<string>('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const [importInput, setImportInput] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<SaveData | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const resetConfirmReady = useDelayedConfirm(confirmReset);
  const [debugSectionRevealed, setDebugSectionRevealed] = useState(false);
  const secretTapTimesRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      audioEngine.stopPreviewBgm();
    };
  }, []);

  const showDebugSection = debugEnabled || debugSectionRevealed;
  const shortBuildId = updateState.currentBuildId
    ? updateState.currentBuildId.slice(0, 7)
    : 'local';

  const handleSecretFooterTap = () => {
    const now = Date.now();
    const recent = secretTapTimesRef.current.filter((t) => now - t <= DEBUG_TRIGGER_WINDOW_MS);
    recent.push(now);
    secretTapTimesRef.current = recent;
    if (recent.length >= DEBUG_TRIGGER_TAPS) {
      secretTapTimesRef.current = [];
      setDebugSectionRevealed(true);
      audioEngine.playCoinChime();
    }
  };

  const activeBgmTrack = getBgmTrackMeta(audioStatus.bgmTheme);

  const handleGenerateExport = async () => {
    if (!save) return;
    setExportBusy(true);
    setExportMessage(null);
    try {
      const code = await encodeSaveCode(save);
      setExportCode(code);
      setExportMessage(`已生成存档码（${code.length} 字符，已启用完整性校验）`);
    } catch {
      setExportMessage('导出失败，当前浏览器暂不支持存档压缩');
    } finally {
      setExportBusy(false);
    }
  };

  const handleCopyExport = async () => {
    if (!exportCode) return;
    const ok = await copyTextToClipboard(exportCode);
    setExportMessage(
      ok ? '✅ 已复制到剪贴板，可粘贴到备忘录或主屏幕应用' : '请长按文本框手动全选复制',
    );
  };

  const handleValidateImport = async () => {
    setImportBusy(true);
    setImportError(null);
    setPendingImport(null);
    try {
      const result = await decodeSaveCode(importInput);
      if (!result.ok) {
        setImportError(result.message);
      } else {
        setPendingImport(result.save);
      }
    } finally {
      setImportBusy(false);
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    audioEngine.playCaptureHeart();
    onImportSave(pendingImport);
    setPendingImport(null);
    setImportInput('');
    setImportError(null);
  };

  const previewUnlockedCount = pendingImport
    ? COLLECTIBLE_CREATURE_IDS.filter((id) => pendingImport.meta.unlockedCreatures.includes(id))
        .length
    : 0;

  return (
    <div
      data-testid="settings-modal"
      role="dialog"
      aria-modal="true"
      aria-label={zhCN.m4.settingsTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          audioEngine.playFlipperClick();
          onClose();
        }
      }}
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/72 backdrop-blur-xs"
    >
      <div className="sticker-card flex max-h-[88dvh] w-full max-w-[390px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-extrabold text-[#462c49]">
              ⚙️ {zhCN.m4.settingsTitle}
            </h2>
            <p className="text-[11px] font-bold text-[#5a385e]/85">{zhCN.m4.settingsSubtitle}</p>
          </div>
          <button
            type="button"
            data-testid="settings-close-btn"
            onClick={() => {
              audioEngine.playFlipperClick();
              onClose();
            }}
            className="sticker-btn min-h-[36px] shrink-0 whitespace-nowrap bg-[#f7ebd4] px-3 py-1.5 text-xs font-extrabold text-[#462c49]"
          >
            关闭
          </button>
        </div>

        {/* Scrollable Content with subtle bottom fade cue */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5 pb-5">
            {/* 1. Audio & Procedural Dungeon + Camp BGMs */}
            <section className="rounded-2xl border-2 border-[#462c49]/18 bg-[#fff8ec] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-[#462c49]">🎵 音频与地牢 BGM</h3>
                <div className="flex shrink-0 items-center gap-1">
                  {audioStatus.bgmPlaying && (
                    <span
                      data-testid="settings-bgm-source"
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                        audioStatus.activeBgmSource === 'file'
                          ? 'bg-[#5bd1a4]/35 text-[#1d3a2f]'
                          : 'bg-[#b58cff]/28 text-[#462c49]'
                      }`}
                    >
                      {audioStatus.activeBgmSource === 'file' ? 'MP3 高品音轨' : '合成兜底'}
                    </span>
                  )}
                  <span className="rounded-full bg-[#f7ebd4] px-2 py-0.5 text-[10px] font-extrabold text-[#5a385e]">
                    {audioStatus.bgmPlaying ? `播放中 · ${activeBgmTrack.shortLabel}` : '已停止'}
                  </span>
                </div>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="settings-sfx-toggle"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.setSfxEnabled(!audioStatus.sfxEnabled);
                  }}
                  className={`sticker-btn min-h-[36px] py-1.5 text-[11px] font-extrabold ${
                    audioStatus.sfxEnabled
                      ? 'bg-[#5bd1a4] text-[#1d3a2f]'
                      : 'bg-[#e5d8c3] text-[#5a385e]'
                  }`}
                >
                  {audioStatus.sfxEnabled ? '🔊 音效开' : '🔈 音效关'}
                </button>
                <button
                  type="button"
                  data-testid="settings-bgm-toggle"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.setBgmEnabled(!audioStatus.bgmEnabled);
                  }}
                  className={`sticker-btn min-h-[36px] py-1.5 text-[11px] font-extrabold ${
                    audioStatus.bgmEnabled
                      ? 'bg-[#ffbe55] text-[#23152a]'
                      : 'bg-[#e5d8c3] text-[#5a385e]'
                  }`}
                >
                  {audioStatus.bgmEnabled ? '🎶 BGM开' : '🔇 BGM关'}
                </button>
                <button
                  type="button"
                  data-testid="settings-mute-toggle"
                  onClick={() => audioEngine.toggleMuted()}
                  className={`sticker-btn min-h-[36px] py-1.5 text-[11px] font-extrabold ${
                    audioStatus.muted
                      ? 'bg-[#ff7b6b] text-[#fff8ec]'
                      : 'bg-[#f7ebd4] text-[#462c49]'
                  }`}
                >
                  {audioStatus.muted ? '🔇 已静音' : '🔔 有声'}
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-[#5a385e]">🎼 主题试听</span>
                <span className="truncate text-[10px] font-bold text-[#5a385e]/80">
                  {activeBgmTrack.mood}
                </span>
              </div>

              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {ALL_BGM_META.map((track) => {
                  const isPlaying = audioStatus.bgmPlaying && audioStatus.bgmTheme === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      data-testid={`settings-bgm-${track.id}`}
                      aria-pressed={isPlaying}
                      onClick={() => void audioEngine.previewBgm(track.id)}
                      className={`min-h-[34px] rounded-full border-2 px-2 py-1.5 text-center text-[11px] font-extrabold transition-colors ${
                        isPlaying
                          ? 'border-[#462c49] bg-[#b58cff]/45 text-[#23152a] shadow-[0_2px_0_#462c49]'
                          : 'border-[#462c49]/18 bg-[#f7ebd4]/85 text-[#462c49]'
                      }`}
                    >
                      <span className="block truncate">
                        {isPlaying ? '⏹ ' : '▶ '}
                        {track.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Controls & Twin-Deck Camera */}
            <section className="rounded-2xl border-2 border-[#462c49]/18 bg-[#fff8ec] p-2.5">
              <h3 className="text-xs font-extrabold text-[#462c49]">🎮 操控与双层视角</h3>

              {save && (
                <div className="mt-2">
                  <button
                    type="button"
                    data-testid="settings-control-mode-btn"
                    onClick={() => {
                      audioEngine.playFlipperClick();
                      onToggleControlMode();
                    }}
                    className="sticker-btn min-h-[38px] w-full bg-[#f7ebd4] py-1.5 text-xs font-extrabold text-[#462c49]"
                  >
                    {controlMode === 'one-hand' ? '☝️ 单手操控模式' : '🙌 双手操控模式'}
                  </button>
                </div>
              )}

              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {CAMERA_MODE_OPTIONS.map((opt) => {
                  const active = cameraMode === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => {
                        audioEngine.playFlipperClick();
                        onSelectCameraMode(opt.mode);
                      }}
                      className={`min-h-[42px] rounded-lg border px-1.5 py-1.5 text-center text-[10px] leading-tight font-extrabold ${
                        active
                          ? 'border-[#462c49] bg-[#ffbe55] text-[#23152a]'
                          : 'border-[#462c49]/20 bg-[#f7ebd4]/80 text-[#462c49]'
                      }`}
                    >
                      <div>{opt.label}</div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playFlipperClick();
                  onTogglePerfOverlay();
                }}
                className="mt-2 flex min-h-[36px] w-full items-center justify-between rounded-xl border border-[#462c49]/15 bg-[#f7ebd4]/70 px-2.5 py-1.5 text-xs font-extrabold text-[#462c49]"
              >
                <span>📊 战斗帧率浮层</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    showPerfOverlay
                      ? 'bg-[#5bd1a4] text-[#1d3a2f]'
                      : 'bg-[#462c49]/15 text-[#462c49]'
                  }`}
                >
                  {showPerfOverlay ? '已开启' : '已关闭'}
                </span>
              </button>
            </section>

            {/* 3. PKP1. Save Code Export & Import */}
            <section className="rounded-2xl border-2 border-[#462c49]/22 bg-[#fff8ec] p-2.5">
              <h3 className="text-xs font-extrabold text-[#462c49]">📦 {zhCN.m4.saveCodeTitle}</h3>
              <p className="mt-0.5 text-[11px] leading-snug text-[#5a385e]/85">
                {zhCN.m4.saveCodeHint}
              </p>

              {/* Export Block */}
              <div className="mt-2 rounded-xl bg-[#f7ebd4]/75 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#462c49]">导出当前存档</span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="settings-export-btn"
                      disabled={!save || exportBusy}
                      onClick={() => void handleGenerateExport()}
                      className="sticker-btn min-h-[34px] whitespace-nowrap bg-[#ffbe55] px-3 py-1 text-[11px] font-extrabold text-[#23152a] disabled:opacity-50"
                    >
                      {exportBusy ? '生成中…' : '生成存档码'}
                    </button>
                    {exportCode && (
                      <button
                        type="button"
                        data-testid="settings-copy-btn"
                        onClick={() => void handleCopyExport()}
                        className="sticker-btn min-h-[34px] whitespace-nowrap bg-[#5bd1a4] px-3 py-1 text-[11px] font-extrabold text-[#1d3a2f]"
                      >
                        复制
                      </button>
                    )}
                  </div>
                </div>
                {!save && (
                  <p className="mt-1 text-[11px] font-semibold text-[#5a385e]/80">
                    尚未创建本地存档，领养初始宠后即可导出，或直接在下方导入已有存档码。
                  </p>
                )}
                {exportCode && (
                  <textarea
                    data-testid="settings-export-output"
                    readOnly
                    rows={3}
                    value={exportCode}
                    onFocus={(e) => e.currentTarget.select()}
                    className="mt-1.5 w-full rounded-lg border border-[#462c49]/25 bg-white p-1.5 font-mono text-[11px] leading-tight text-[#23152a]"
                  />
                )}
                {exportMessage && (
                  <p
                    data-testid="settings-export-msg"
                    className="mt-1 text-[11px] font-bold text-[#1f6248]"
                  >
                    {exportMessage}
                  </p>
                )}
              </div>

              {/* Import Block */}
              <div className="mt-2 rounded-xl bg-[#f7ebd4]/75 p-2">
                <label
                  htmlFor="pkp1-import-textarea"
                  className="block text-xs font-extrabold text-[#462c49]"
                >
                  导入 PKP1. 存档码 / 备份 JSON
                </label>
                <textarea
                  id="pkp1-import-textarea"
                  data-testid="settings-import-input"
                  rows={3}
                  value={importInput}
                  onChange={(e) => {
                    setImportInput(e.target.value);
                    setImportError(null);
                    setPendingImport(null);
                  }}
                  placeholder="在此粘贴 PKP1. 存档码或备份 JSON（自动忽略多余空白）"
                  className="mt-1 w-full rounded-lg border border-[#462c49]/25 bg-white p-1.5 font-mono text-[11px] leading-tight text-[#23152a] placeholder:font-sans placeholder:text-[#5a385e]/55"
                />
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="settings-validate-btn"
                    disabled={importBusy || !importInput.trim()}
                    onClick={() => void handleValidateImport()}
                    className="sticker-btn min-h-[34px] bg-[#b58cff] px-3 py-1 text-[11px] font-extrabold text-[#23152a] disabled:opacity-50"
                  >
                    {importBusy ? '校验中…' : '校验并预览'}
                  </button>
                  {importInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setImportInput('');
                        setImportError(null);
                        setPendingImport(null);
                      }}
                      className="min-h-[30px] px-2 text-[11px] font-bold text-[#5a385e]/80 underline"
                    >
                      清空输入
                    </button>
                  )}
                </div>

                {importError && (
                  <p
                    data-testid="settings-import-error"
                    className="mt-1.5 rounded-lg bg-[#ff7b6b]/20 px-2 py-1.5 text-[11px] font-extrabold text-[#9b1c1c]"
                  >
                    ⚠️ {importError}
                  </p>
                )}

                {pendingImport && (
                  <div
                    data-testid="settings-import-preview"
                    className="mt-2 rounded-xl border-2 border-[#5bd1a4] bg-[#e9fbf3] p-2 text-[11px] text-[#1d3a2f]"
                  >
                    <div className="font-extrabold">✅ 存档校验通过 · 内容预览</div>
                    <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 font-bold">
                      <span>⭐ {pendingImport.meta.starCoins} 星币</span>
                      <span>
                        📖 图鉴 {previewUnlockedCount}/{COLLECTIBLE_CREATURE_IDS.length}
                      </span>
                      <span>
                        🏆 首通{' '}
                        {
                          pendingImport.meta.firstClearFloors.filter((f) => f <= TOTAL_TABLES)
                            .length
                        }
                        /{TOTAL_TABLES} 台
                      </span>
                      {(pendingImport.meta.secretBossCleared ||
                        (pendingImport.meta.trueClearCount ?? 0) > 0) && (
                        <span>🕰️ 幽影钟楼征服者</span>
                      )}
                      {pendingImport.activeRun && (
                        <span>
                          {pendingImport.activeRun.tableNumber === 5
                            ? '⚔️ 隐藏终局 幽影钟楼'
                            : `⚔️ 第 ${pendingImport.activeRun.tableNumber} 台 阶段 ${pendingImport.activeRun.stage}/3`}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        data-testid="settings-confirm-import-btn"
                        onClick={handleConfirmImport}
                        className="sticker-btn min-h-[36px] flex-1 bg-[#5bd1a4] py-1.5 text-xs font-extrabold text-[#1d3a2f]"
                      >
                        确认覆盖导入
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingImport(null)}
                        className="sticker-btn min-h-[36px] bg-[#fff8ec] px-3 py-1.5 text-xs font-extrabold text-[#462c49]"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* 4. Updates, Diagnostics & Reset */}
            <section className="rounded-2xl border-2 border-[#462c49]/18 bg-[#fff8ec] p-2.5">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#462c49]">
                <span>🛡️ 版本与增量更新</span>
                <span className="font-mono text-[10px] opacity-75">
                  {updateState.currentBuildId ? updateState.currentBuildId.slice(0, 12) : 'local'}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={updateState.checking}
                  onClick={() => void updateManager.checkForUpdate(true)}
                  className="sticker-btn min-h-[36px] bg-[#f7ebd4] py-1.5 text-[11px] font-extrabold text-[#462c49] disabled:opacity-60"
                >
                  {updateState.checking ? zhCN.update.checking : zhCN.update.checkNow}
                </button>
                <button
                  type="button"
                  data-testid="settings-open-checklist-btn"
                  onClick={() => {
                    audioEngine.playFlipperClick();
                    onClose();
                    onOpenChecklist();
                  }}
                  className="sticker-btn min-h-[36px] bg-[#f7ebd4] py-1.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  🔍 环境自检页
                </button>
              </div>

              {save && (
                <div className="mt-2 border-t border-[#462c49]/12 pt-2">
                  {!confirmReset ? (
                    <button
                      type="button"
                      data-testid="settings-reset-btn"
                      onClick={() => setConfirmReset(true)}
                      className="min-h-[36px] w-full rounded-xl border border-[#ff7b6b]/55 bg-[#ff7b6b]/12 py-1.5 text-[11px] font-extrabold text-[#9b1c1c]"
                    >
                      🗑️ 重置本地存档
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="settings-reset-cancel-btn"
                        onClick={() => setConfirmReset(false)}
                        className="sticker-btn min-h-[36px] bg-[#f7ebd4] px-3 py-1.5 text-[11px] font-extrabold text-[#462c49]"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        data-testid="settings-reset-confirm-btn"
                        disabled={!resetConfirmReady}
                        onClick={() => {
                          setConfirmReset(false);
                          onResetSave();
                        }}
                        className="sticker-btn min-h-[36px] bg-[#ff7b6b] py-1.5 text-[11px] font-extrabold text-[#fff8ec] disabled:opacity-50"
                      >
                        确认清空全部进度
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 5. Hidden Debug Mode & Stage-Jump Panel (stays inside lazy SettingsModal chunk) */}
            {showDebugSection && (
              <section
                data-testid="settings-debug-section"
                className="rounded-2xl border-2 border-[#a879e6]/55 bg-[#23152a] p-2.5 text-[#fff8ec]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-extrabold text-[#ffbe55]">🛠️ 调试模式</h3>
                    {debugQueryForced && !localDebugMode && (
                      <p className="text-[10px] font-bold text-[#c9c3de]">
                        当前由 URL ?debug=1 启用
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="settings-debug-toggle"
                    onClick={() => {
                      audioEngine.playFlipperClick();
                      onToggleDebugMode();
                    }}
                    className={`sticker-btn min-h-[34px] shrink-0 px-3 py-1 text-[11px] font-extrabold ${
                      localDebugMode ? 'bg-[#5bd1a4] text-[#1d3a2f]' : 'bg-[#f7ebd4] text-[#462c49]'
                    }`}
                  >
                    {localDebugMode ? '✅ 已开启（关闭）' : '开启调试模式'}
                  </button>
                </div>

                {debugEnabled && (
                  <div
                    data-testid="settings-debug-jump-panel"
                    className="mt-2.5 border-t border-white/15 pt-2"
                  >
                    <div className="text-[10px] font-extrabold text-[#d6b26e]">
                      🚀 跳关测试（完整地牢模式）
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                      {DEBUG_STANDARD_TABLES.map((t) => (
                        <button
                          key={t}
                          type="button"
                          data-testid={`settings-debug-jump-table-${t}`}
                          onClick={() => {
                            audioEngine.playFlipperClick();
                            onDebugJumpTable(t);
                          }}
                          className="min-h-[34px] rounded-xl border border-[#ffbe55]/40 bg-white/10 px-1.5 py-1 text-[11px] font-extrabold text-[#fff8ec] active:scale-95"
                        >
                          台 {t}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      data-testid="settings-debug-jump-table-5"
                      onClick={() => {
                        audioEngine.playCaptureHeart();
                        onDebugJumpTable(5);
                      }}
                      className="mt-1.5 min-h-[36px] w-full rounded-xl border border-[#a879e6]/70 bg-[#a879e6]/25 px-2.5 py-1.5 text-[11px] font-extrabold text-[#f2ecff] active:scale-95"
                    >
                      🕰️ 直跳 台 5 幽影钟楼（满编 3 宠阵容）
                    </button>
                    <button
                      type="button"
                      data-testid="settings-debug-jump-secret-choice"
                      onClick={() => {
                        audioEngine.playCoinChime();
                        onDebugJumpSecretChoice();
                      }}
                      className="mt-1.5 min-h-[36px] w-full rounded-xl border border-[#d6b26e]/65 bg-[#d6b26e]/20 px-2.5 py-1.5 text-[11px] font-extrabold text-[#ffe4b5] active:scale-95"
                    >
                      🏆 直达「台 4 通关 · 隐藏终局抉择页」
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* Subtle version footnote — tap 5 times within 2.5s to reveal Debug Mode */}
            <div className="pt-1 text-center">
              <button
                type="button"
                data-testid="settings-debug-secret-trigger"
                onClick={handleSecretFooterTap}
                className="mx-auto inline-block select-none px-3 py-1 font-mono text-[10px] font-semibold text-[#5a385e]/45 transition-opacity active:opacity-75"
              >
                Poko Pinball · Build {shortBuildId}
              </button>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-5 bg-gradient-to-t from-[#fff8ec] to-transparent"
          />
        </div>
      </div>
    </div>
  );
}
