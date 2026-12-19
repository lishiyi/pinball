import { zhCN } from '../locales/zh-CN';

interface LandscapeGuardProps {
  visible: boolean;
}

export function LandscapeGuard({ visible }: LandscapeGuardProps) {
  return (
    <div
      data-testid="landscape-guard"
      role="dialog"
      aria-modal="true"
      aria-hidden={!visible}
      className="landscape-guard fixed inset-0 z-50 flex-col items-center justify-center bg-[#23152a]/96 px-6 text-center text-[#fff8ec]"
    >
      <div className="sticker-card max-w-sm p-5 text-center">
        <div className="text-3xl">📱↩️</div>
        <h2 className="mt-2 text-base font-extrabold text-[#462c49]">{zhCN.landscape.title}</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#462c49]/80">
          {zhCN.landscape.description}
        </p>
      </div>
    </div>
  );
}
