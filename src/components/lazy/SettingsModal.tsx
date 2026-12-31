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
import { GameIcon } from '../GameIcon';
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
  const [exportCode, setExportCode] = useState('');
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
  const activeBgmTrack = getBgmTrackMeta(audioStatus.bgmTheme);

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
      ok ? '已复制到剪贴板，可粘贴到备忘录或主屏幕应用' : '请长按文本框手动全选复制',
    );
  };

  const handleValidateImport = async () => {
    setImportBusy(true);
    setImportError(null);
    setPendingImport(null);
    try {
      const result = await decodeSaveCode(importInput);
      if (!result.ok) setImportError(result.message);
      else setPendingImport(result.save);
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
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/78 backdrop-blur-xs"
    >
      <div className="cabinet-modal flex max-h-[88dvh] w-full max-w-[396px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="inline-flex items-center gap-1.5 truncate text-base font-black text-[#ffe5a3]">
              <GameIcon name="settings" size={17} />
              <span>{zhCN.m4.settingsTitle}</span>
            </h2>
            <p className="text-[11px] font-bold text-[#e8d8be]/75">{zhCN.m4.settingsSubtitle}</p>
          </div>
          <button
            type="button"
            data-testid="settings-close-btn"
            onClick={() => {
              audioEngine.playFlipperClick();
              onClose();
            }}
            className="arcade-btn arcade-btn-plum min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-extrabold"
          >
            关闭
          </button>
        </div>

        {/* Scrollable Cabinet Control Deck */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5 pb-5">
            {/* 1. Audio & Dungeon Jukebox */}
            <section className="cabinet-well p-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ffe5a3]">
                  <GameIcon name="music" size={14} />
                  <span>音频与地牢 BGM</span>
                </h3>
                <div className="flex shrink-0 items-center gap-1">
                  {audioStatus.bgmPlaying && (
                    <span
                      data-testid="settings-bgm-source"
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                        audioStatus.activeBgmSource === 'file'
                          ? 'bg-[#5bd1a4]/25 text-[#9ff0d1]'
                          : 'bg-[#b58cff]/25 text-[#e5d4ff]'
                      }`}
                    >
                      {audioStatus.activeBgmSource === 'file' ? 'MP3 高品音轨' : '合成兜底'}
                    </span>
                  )}
                  <span className="rounded-full border border-white/10 bg-[#2a1a38] px-2 py-0.5 text-[10px] font-extrabold text-[#e8d8be]">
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
                  className={`arcade-btn inline-flex min-h-[36px] items-center justify-center gap-1 py-1.5 text-[11px] font-extrabold ${
                    audioStatus.sfxEnabled ? 'arcade-btn-emerald' : 'arcade-btn-plum opacity-70'
                  }`}
                >
                  <GameIcon name={audioStatus.sfxEnabled ? 'volumeOn' : 'volumeOff'} size={13} />
                  <span>{audioStatus.sfxEnabled ? '音效开' : '音效关'}</span>
                </button>
                <button
                  type="button"
                  data-testid="settings-bgm-toggle"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.setBgmEnabled(!audioStatus.bgmEnabled);
                  }}
                  className={`arcade-btn inline-flex min-h-[36px] items-center justify-center gap-1 py-1.5 text-[11px] font-extrabold ${
                    audioStatus.bgmEnabled ? 'arcade-btn-brass' : 'arcade-btn-plum opacity-70'
                  }`}
                >
                  <GameIcon name={audioStatus.bgmEnabled ? 'music' : 'volumeOff'} size={13} />
                  <span>{audioStatus.bgmEnabled ? 'BGM开' : 'BGM关'}</span>
                </button>
                <button
                  type="button"
                  data-testid="settings-mute-toggle"
                  onClick={() => audioEngine.toggleMuted()}
                  className={`arcade-btn inline-flex min-h-[36px] items-center justify-center gap-1 py-1.5 text-[11px] font-extrabold ${
                    audioStatus.muted ? 'arcade-btn-crimson' : 'arcade-btn-plum'
                  }`}
                >
                  <GameIcon name={audioStatus.muted ? 'volumeOff' : 'bell'} size={13} />
                  <span>{audioStatus.muted ? '已静音' : '有声'}</span>
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#e8d8be]">
                  <GameIcon name="music" size={12} />
                  <span>主题试听</span>
                </span>
                <span className="truncate text-[10px] font-bold text-[#e8d8be]/65">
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
                      className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-full border px-2 py-1.5 text-[11px] font-extrabold transition-colors ${
                        isPlaying
                          ? 'border-[#d6bcff] bg-[#7648c4] text-[#fff5e4]'
                          : 'border-white/15 bg-[#261734] text-[#e8d8be]'
                      }`}
                    >
                      <GameIcon name={isPlaying ? 'stop' : 'play'} size={11} />
                      <span className="truncate">{track.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Controls & Twin-Deck Camera */}
            <section className="cabinet-well p-2.5">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ffe5a3]">
                <GameIcon name="joystick" size={14} />
                <span>操控与双层视角</span>
              </h3>

              {save && (
                <button
                  type="button"
                  data-testid="settings-control-mode-btn"
                  onClick={() => {
                    audioEngine.playFlipperClick();
                    onToggleControlMode();
                  }}
                  className="arcade-btn arcade-btn-plum mt-2 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 py-1.5 text-xs font-extrabold"
                >
                  <GameIcon name={controlMode === 'one-hand' ? 'oneHand' : 'twoHands'} size={14} />
                  <span>{controlMode === 'one-hand' ? '单手操控模式' : '双手操控模式'}</span>
                </button>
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
                      className={`min-h-[40px] rounded-xl border px-1.5 py-1.5 text-center text-[10px] leading-tight font-extrabold ${
                        active
                          ? 'border-[#ffe6a3] bg-[#ffbe55] text-[#221206]'
                          : 'border-white/15 bg-[#261734] text-[#e8d8be]'
                      }`}
                    >
                      {opt.label}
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
                className="mt-2 flex min-h-[36px] w-full items-center justify-between rounded-xl border border-white/12 bg-[#251733] px-2.5 py-1.5 text-xs font-extrabold text-[#fff5e4]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <GameIcon name="chart" size={13} />
                  <span>战斗帧率浮层</span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    showPerfOverlay ? 'bg-[#5bd1a4] text-[#0e2c21]' : 'bg-white/12 text-[#e8d8be]'
                  }`}
                >
                  {showPerfOverlay ? '已开启' : '已关闭'}
                </span>
              </button>
            </section>

            {/* 3. PKP1. Save Code Export & Import */}
            <section className="cabinet-well p-2.5">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ffe5a3]">
                <GameIcon name="box" size={14} />
                <span>{zhCN.m4.saveCodeTitle}</span>
              </h3>
              <p className="mt-0.5 text-[11px] leading-snug text-[#e8d8be]/75">
                {zhCN.m4.saveCodeHint}
              </p>

              <div className="mt-2 rounded-xl border border-white/10 bg-[#251733] p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#fff5e4]">导出当前存档</span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="settings-export-btn"
                      disabled={!save || exportBusy}
                      onClick={() => void handleGenerateExport()}
                      className="arcade-btn arcade-btn-brass min-h-[34px] whitespace-nowrap px-3 py-1 text-[11px] font-black disabled:opacity-50"
                    >
                      {exportBusy ? '生成中…' : '生成存档码'}
                    </button>
                    {exportCode && (
                      <button
                        type="button"
                        data-testid="settings-copy-btn"
                        onClick={() => void handleCopyExport()}
                        className="arcade-btn arcade-btn-emerald min-h-[34px] whitespace-nowrap px-3 py-1 text-[11px] font-black"
                      >
                        复制
                      </button>
                    )}
                  </div>
                </div>
                {!save && (
                  <p className="mt-1 text-[11px] font-semibold text-[#e8d8be]/70">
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
                    className="mt-1.5 w-full rounded-lg border border-[#d4a85c]/35 bg-[#120a1a] p-1.5 font-mono text-[11px] leading-tight text-[#ffe5a3]"
                  />
                )}
                {exportMessage && (
                  <p
                    data-testid="settings-export-msg"
                    className="mt-1 text-[11px] font-bold text-[#7fe6bf]"
                  >
                    {exportMessage}
                  </p>
                )}
              </div>

              <div className="mt-2 rounded-xl border border-white/10 bg-[#251733] p-2">
                <label
                  htmlFor="pkp1-import-textarea"
                  className="block text-xs font-extrabold text-[#fff5e4]"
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
                  className="mt-1 w-full rounded-lg border border-[#d4a85c]/35 bg-[#120a1a] p-1.5 font-mono text-[11px] leading-tight text-[#fff5e4] placeholder:font-sans placeholder:text-[#e8d8be]/45"
                />
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="settings-validate-btn"
                    disabled={importBusy || !importInput.trim()}
                    onClick={() => void handleValidateImport()}
                    className="arcade-btn arcade-btn-amethyst min-h-[34px] px-3 py-1 text-[11px] font-black disabled:opacity-50"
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
                      className="min-h-[30px] px-2 text-[11px] font-bold text-[#e8d8be]/70 underline"
                    >
                      清空输入
                    </button>
                  )}
                </div>

                {importError && (
                  <p
                    data-testid="settings-import-error"
                    className="mt-1.5 flex items-center gap-1 rounded-lg border border-[#ff7b6b]/45 bg-[#ff7b6b]/15 px-2 py-1.5 text-[11px] font-extrabold text-[#ffb4ab]"
                  >
                    <GameIcon name="warn" size={12} />
                    <span>{importError}</span>
                  </p>
                )}

                {pendingImport && (
                  <div
                    data-testid="settings-import-preview"
                    className="mt-2 rounded-xl border border-[#5bd1a4]/65 bg-[#142d24] p-2 text-[11px] text-[#d8fff0]"
                  >
                    <div className="inline-flex items-center gap-1 font-extrabold text-[#7fe6bf]">
                      <GameIcon name="check" size={12} />
                      <span>存档校验通过 · 内容预览</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 font-bold">
                      <span className="inline-flex items-center gap-1">
                        <GameIcon name="starCoin" size={11} />
                        {pendingImport.meta.starCoins} 星币
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <GameIcon name="pokedex" size={11} />
                        图鉴 {previewUnlockedCount}/{COLLECTIBLE_CREATURE_IDS.length}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <GameIcon name="trophy" size={11} />
                        首通{' '}
                        {
                          pendingImport.meta.firstClearFloors.filter((f) => f <= TOTAL_TABLES)
                            .length
                        }
                        /{TOTAL_TABLES} 台
                      </span>
                      {(pendingImport.meta.secretBossCleared ||
                        (pendingImport.meta.trueClearCount ?? 0) > 0) && (
                        <span className="inline-flex items-center gap-1">
                          <GameIcon name="clocktower" size={11} />
                          幽影钟楼征服者
                        </span>
                      )}
                      {pendingImport.activeRun && (
                        <span className="inline-flex items-center gap-1">
                          <GameIcon name="sword" size={11} />
                          {pendingImport.activeRun.tableNumber === 5
                            ? '隐藏终局 幽影钟楼'
                            : `第 ${pendingImport.activeRun.tableNumber} 台 阶段 ${pendingImport.activeRun.stage}/3`}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        data-testid="settings-confirm-import-btn"
                        onClick={handleConfirmImport}
                        className="arcade-btn arcade-btn-emerald min-h-[36px] flex-1 py-1.5 text-xs font-black"
                      >
                        确认覆盖导入
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingImport(null)}
                        className="arcade-btn arcade-btn-plum min-h-[36px] px-3 py-1.5 text-xs font-extrabold"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* 4. Updates, Diagnostics & Reset */}
            <section className="cabinet-well p-2.5">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#ffe5a3]">
                <span className="inline-flex items-center gap-1.5">
                  <GameIcon name="shield" size={14} />
                  <span>版本与增量更新</span>
                </span>
                <span className="font-mono text-[10px] text-[#e8d8be]/70">
                  {updateState.currentBuildId ? updateState.currentBuildId.slice(0, 12) : 'local'}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={updateState.checking}
                  onClick={() => void updateManager.checkForUpdate(true)}
                  className="arcade-btn arcade-btn-plum min-h-[36px] py-1.5 text-[11px] font-extrabold disabled:opacity-60"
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
                  className="arcade-btn arcade-btn-plum inline-flex min-h-[36px] items-center justify-center gap-1 py-1.5 text-[11px] font-extrabold"
                >
                  <GameIcon name="search" size={12} />
                  <span>环境自检页</span>
                </button>
              </div>

              {save && (
                <div className="mt-2 border-t border-white/10 pt-2">
                  {!confirmReset ? (
                    <button
                      type="button"
                      data-testid="settings-reset-btn"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl border border-[#ff7b6b]/55 bg-[#ff7b6b]/14 py-1.5 text-[11px] font-extrabold text-[#ffb4ab]"
                    >
                      <GameIcon name="trash" size={13} />
                      <span>重置本地存档</span>
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="settings-reset-cancel-btn"
                        onClick={() => setConfirmReset(false)}
                        className="arcade-btn arcade-btn-plum min-h-[36px] px-3 py-1.5 text-[11px] font-extrabold"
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
                        className="arcade-btn arcade-btn-crimson min-h-[36px] py-1.5 text-[11px] font-extrabold disabled:opacity-50"
                      >
                        确认清空全部进度
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 5. Hidden Debug Mode & Stage-Jump Panel */}
            {showDebugSection && (
              <section
                data-testid="settings-debug-section"
                className="rounded-2xl border-2 border-[#a879e6]/55 bg-[#171128] p-2.5 text-[#fff5e4]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#ffe394]">
                      <GameIcon name="wrench" size={13} />
                      <span>调试模式</span>
                    </h3>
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
                    className={`arcade-btn inline-flex min-h-[34px] shrink-0 items-center gap-1 px-3 py-1 text-[11px] font-extrabold ${
                      localDebugMode ? 'arcade-btn-emerald' : 'arcade-btn-plum'
                    }`}
                  >
                    {localDebugMode && <GameIcon name="check" size={12} />}
                    <span>{localDebugMode ? '已开启（关闭）' : '开启调试模式'}</span>
                  </button>
                </div>

                {debugEnabled && (
                  <div
                    data-testid="settings-debug-jump-panel"
                    className="mt-2.5 border-t border-white/15 pt-2"
                  >
                    <div className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#e6c47e]">
                      <GameIcon name="rocket" size={12} />
                      <span>跳关测试（完整地牢模式）</span>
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
                          className="min-h-[34px] rounded-xl border border-[#d4a85c]/40 bg-white/10 px-1.5 py-1 text-[11px] font-extrabold text-[#fff5e4] active:scale-95"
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
                      className="mt-1.5 inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl border border-[#a879e6]/70 bg-[#a879e6]/25 px-2.5 py-1.5 text-[11px] font-extrabold text-[#f2ecff] active:scale-95"
                    >
                      <GameIcon name="clocktower" size={13} />
                      <span>直跳 台 5 幽影钟楼（满编 3 宠阵容）</span>
                    </button>
                    <button
                      type="button"
                      data-testid="settings-debug-jump-secret-choice"
                      onClick={() => {
                        audioEngine.playCoinChime();
                        onDebugJumpSecretChoice();
                      }}
                      className="mt-1.5 inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl border border-[#d6b26e]/65 bg-[#d6b26e]/20 px-2.5 py-1.5 text-[11px] font-extrabold text-[#ffe4b5] active:scale-95"
                    >
                      <GameIcon name="trophy" size={13} />
                      <span>直达「台 4 通关 · 隐藏终局抉择页」</span>
                    </button>
                  </div>
                )}
              </section>
            )}

            <div className="pt-1 text-center">
              <button
                type="button"
                data-testid="settings-debug-secret-trigger"
                onClick={handleSecretFooterTap}
                className="mx-auto inline-block select-none px-3 py-1 font-mono text-[10px] font-semibold text-[#e8d8be]/40 transition-opacity active:opacity-75"
              >
                Poko Pinball · Build {shortBuildId}
              </button>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-5 bg-gradient-to-t from-[#21142c] to-transparent"
          />
        </div>
      </div>
    </div>
  );
}
