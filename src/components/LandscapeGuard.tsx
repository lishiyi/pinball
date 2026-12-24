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
      <div className="sticker-card max-w-sm px-6 py-5 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#462c49]/25 bg-[#ffbe55]/30">
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="text-[#462c49]"
          >
            <rect
              x="7"
              y="3"
              width="12"
              height="20"
              rx="2.8"
              stroke="currentColor"
              strokeWidth="2.2"
              fill="#fff8ec"
            />
            <circle cx="13" cy="19.5" r="1.1" fill="currentColor" />
            <path
              d="M22.5 9.5C24.2 11.4 24.5 14.3 23.2 16.6C22.4 18 21.1 19 19.6 19.4"
              stroke="#ff7b6b"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M21 7.5L22.8 9.7L20.1 10.6"
              stroke="#ff7b6b"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h2 className="mt-2.5 text-base font-extrabold text-[#462c49]">{zhCN.landscape.title}</h2>
        <p className="mt-1.5 text-xs leading-relaxed font-semibold text-[#462c49]/85 text-balance">
          {zhCN.landscape.description}
        </p>
      </div>
    </div>
  );
}
