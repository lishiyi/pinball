import { useState } from 'react';
import type { SaveLoadIssue } from '../game/saveManager';

interface SaveRecoveryBannerProps {
  issue: SaveLoadIssue;
  onDismiss: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below.
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function SaveRecoveryBanner({ issue, onDismiss }: SaveRecoveryBannerProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const headline =
    issue.kind === 'unsupported_version'
      ? `检测到不兼容的高版本存档（v${issue.detectedVersion ?? '?'}），原始数据已自动备份`
      : '检测到旧存档损坏或格式异常，原始数据已自动备份';

  const handleCopy = () => {
    void copyTextSafe(issue.rawBackup).then((ok) => {
      setCopyStatus(ok ? 'copied' : 'failed');
    });
  };

  return (
    <div
      role="alert"
      data-testid="save-recovery-banner"
      className="mx-3 mt-2 shrink-0 rounded-2xl border-2 border-[#ffbe55] bg-[#3a1f2d] px-3 py-2.5 text-[#fff8ec] shadow-md"
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-sm leading-none">⚠️</span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-extrabold text-[#ffbe55]">{headline}</div>
          <p className="mt-1 text-[11px] leading-snug text-[#f7ebd4]/90">
            开启新游戏会覆盖主存档位，但不会清除异常备份。建议先复制备份数据妥善留存，或前往设置导入
            PKP1. 存档码恢复。
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="copy-corrupt-backup-btn"
              onClick={handleCopy}
              className="sticker-btn bg-[#ffbe55] px-2.5 py-1 text-[11px] font-extrabold text-[#23152a]"
            >
              {copyStatus === 'copied'
                ? '✅ 已复制备份'
                : copyStatus === 'failed'
                  ? '复制失败（已存于本地备份）'
                  : '📋 复制备份数据'}
            </button>
            <button
              type="button"
              data-testid="dismiss-save-issue-btn"
              onClick={onDismiss}
              className="sticker-btn bg-[#f7ebd4] px-2.5 py-1 text-[11px] font-extrabold text-[#462c49]"
            >
              知晓并继续
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
