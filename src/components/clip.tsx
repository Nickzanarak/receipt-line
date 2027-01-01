import type { ReactNode } from "react";

/*
  Our own character: a black binder clip that holds a bill in its mouth. Its
  ears are the wire loops, and it has the red pen. Drawn in joints, so that the
  same drawing stands still in the LINE menu, moves frame by frame in the
  chat (scripts/line/draw-clip.tsx), and moves by CSS on the web (clip-* in
  globals.css). Without globals.css it only stands there.
*/
const INK = "#1b1b1b";
const WIRE = "#c9ced6";
const PAPER = "#ffffff";
const RED = "#d3121c";

type Point = [x: number, y: number];
/** From the shoulder or hip: the bend in the middle, and the end. */
type Limb = [bend: Point, end: Point];

export interface Pose {
  /** Degrees. */
  lean?: number;
  head?: number;
  earLeft?: number;
  earRight?: number;
  /** Where the eyes look, from -1 to 1. */
  look?: Point;
  eyes?: "open" | "shut" | "glad";
  mouth?: "smile" | "open" | "unsure";
  /** How high it is above the ground. */
  up?: number;
  armLeft?: Limb;
  armRight?: Limb;
  legLeft?: Limb;
  legRight?: Limb;
  /** In the hands, drawn from the middle of the hand. */
  inLeft?: ReactNode;
  inRight?: ReactNode;
  /** Something behind it or in front of it. */
  behind?: ReactNode;
  front?: ReactNode;
}

const HIPS: [Point, Point] = [[103, 226], [139, 226]];
const SHOULDERS: [Point, Point] = [[80, 168], [162, 168]];

const Arm = ({ from, limb: [bend, end], name, children }: { from: Point; limb: Limb; name: string; children?: ReactNode }) => (
  <g className={name}>
    <path d={`M${from}Q${bend} ${end}`} fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" />
    <g transform={`translate(${end})`}>
      {children}
      <circle r="9.5" fill={PAPER} stroke={INK} strokeWidth="4.5" />
    </g>
  </g>
);

const Leg = ({ from, limb: [bend, end], name, turned }: { from: Point; limb: Limb; name: string; turned: number }) => (
  <g className={name}>
    <path d={`M${from}Q${bend} ${end}`} fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" />
    <path
      transform={`translate(${end}) scale(${turned} 1)`}
      d="M-8 7C-9-4 2-8 8-4C18-2 22 2 21 8Z"
      fill={RED}
      stroke={INK}
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
  </g>
);

function Ear({ side, turn, name }: { side: 1 | -1; turn: number; name: string }) {
  const d = "M6 4C2-18-16-34-15-54C-14-72 14-74 17-56C19-40 20-20 22 4";
  return (
    <g className={name}>
      <g transform={`translate(${side === 1 ? 136 : 106} 76) scale(${side} 1) rotate(${turn})`}>
        <g transform="rotate(14)" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={d} stroke={INK} strokeWidth="13" />
          <path d={d} stroke={WIRE} strokeWidth="5" />
        </g>
      </g>
    </g>
  );
}

function Eyes({ eyes, look: [x, y] }: { eyes: NonNullable<Pose["eyes"]>; look: Point }) {
  const at = [101, 141];
  if (eyes !== "open") {
    const d = eyes === "glad" ? "M-12 5C-8-10 8-10 12 5" : "M-12 0C-6 7 6 7 12 0";
    return at.map((middle) => <path key={middle} transform={`translate(${middle} 104)`} d={d} fill="none" stroke={PAPER} strokeWidth="5.5" strokeLinecap="round" />);
  }
  return (
    <g className="clip-eyes">
      {at.map((middle) => (
        <g key={middle} transform={`translate(${middle} 102)`}>
          <ellipse rx="15.5" ry="18" fill={PAPER} />
          <g className="clip-look">
            <g transform={`translate(${x * 6} ${y * 7})`}>
              <circle r="8.5" fill={INK} />
              <circle cx="3" cy="-3.5" r="2.8" fill={PAPER} />
            </g>
          </g>
        </g>
      ))}
    </g>
  );
}

const MOUTHS = {
  smile: <path d="M112 123C115 130 127 130 130 123" fill="none" stroke={PAPER} strokeWidth="4.5" strokeLinecap="round" />,
  open: <path d="M110 121H132C132 136 110 136 110 121Z" fill={RED} stroke={PAPER} strokeWidth="3.5" strokeLinejoin="round" />,
  unsure: <path d="M110 127C115 121 119 131 124 125S131 126 132 125" fill="none" stroke={PAPER} strokeWidth="4.5" strokeLinecap="round" />,
};

/** The bill that it holds is its body too. */
const Body = () => (
  <g className="clip-body">
    <path
      d="M79 146L77 230L87.5 222L98 231L109 223L120 232L131 223L142 231L153.5 222L165 230L162 146Z"
      fill={PAPER}
      stroke={INK}
      strokeWidth="5"
      strokeLinejoin="round"
    />
    <path d="M91 168H124M91 180H117M91 192H121M137 168H150M140 180H150" stroke="#8b8b88" strokeWidth="4" strokeLinecap="round" />
    <path d="M129 197H148" stroke={INK} strokeWidth="6" strokeLinecap="round" />
    <path d="M145 187C130 183 118 190 120 198S140 210 152 204 158 189 136 186" fill="none" stroke={RED} strokeWidth="4" strokeLinecap="round" />
  </g>
);

const Head = ({ head = 0, earLeft = 0, earRight = 0, eyes = "open", look = [0.2, 0.2], mouth = "smile" }: Pose) => (
  <g className="clip-head">
    <g transform={`rotate(${head} 121 146)`}>
      <Ear side={-1} turn={earLeft} name="clip-ear-left" />
      <Ear side={1} turn={earRight} name="clip-ear-right" />
      <path d="M84 74C85 66 90 63 97 63H145C152 63 157 66 158 74L172 138H70Z" fill={INK} stroke={INK} strokeWidth="6" strokeLinejoin="round" />
      <path d="M93 72H118M127 72H131" stroke="#6d6d6b" strokeWidth="4" strokeLinecap="round" />
      <rect x="58" y="133" width="126" height="19" rx="9.5" fill={INK} stroke={PAPER} strokeWidth="2.5" />
      <path d="M72 142.500H150" stroke="#6d6d6b" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M78 117L86 121M76 125L84 128M164 117L156 121M166 125L158 128" stroke={RED} strokeWidth="4" strokeLinecap="round" />
      <Eyes eyes={eyes} look={look} />
      {MOUTHS[mouth]}
    </g>
  </g>
);

const ARM_LEFT: Limb = [[56, 182], [52, 204]];
const ARM_RIGHT: Limb = [[186, 182], [190, 204]];
const LEG_LEFT: Limb = [[101, 246], [99, 262]];
const LEG_RIGHT: Limb = [[142, 246], [143, 262]];

/** The character in the middle of 242 × 280. What it holds may reach further. */
export function ClipFigure(pose: Pose) {
  const { lean = 0, up = 0, armLeft = ARM_LEFT, armRight = ARM_RIGHT, legLeft = LEG_LEFT, legRight = LEG_RIGHT, inLeft, inRight, behind, front } = pose;
  return (
    <g>
      <ellipse className="clip-shadow" cx="121" cy="272" rx={58 - up * 0.5} ry="5.5" fill={INK} opacity="0.16" />
      <g className="clip-all">
        <g transform={`translate(0 ${-up}) rotate(${lean} 121 268)`}>
          {behind}
          <Leg from={HIPS[0]} limb={legLeft} name="clip-leg-left" turned={-1} />
          <Leg from={HIPS[1]} limb={legRight} name="clip-leg-right" turned={1} />
          <Body />
          <Arm from={SHOULDERS[0]} limb={armLeft} name="clip-arm-left">
            {inLeft}
          </Arm>
          <Head {...pose} />
          <Arm from={SHOULDERS[1]} limb={armRight} name="clip-arm-right">
            {inRight}
          </Arm>
          {front}
        </g>
      </g>
    </g>
  );
}

/** The red pen, which points to the upper right when it is not turned. */
export const Pen = ({ turn = 0 }: { turn?: number }) => (
  <g transform={`rotate(${turn})`} stroke={INK} strokeWidth="4.5" strokeLinejoin="round">
    <path d="M-7 30V-34H7V30Z" fill={RED} />
    <path d="M-7-34L0-54L7-34Z" fill={PAPER} />
    <path d="M0-54L-2.5-47H2.500Z" fill={RED} />
    <path d="M-7 22H7" />
  </g>
);

export const SmallBill = ({ turn = 0, scale = 1, colour = PAPER }: { turn?: number; scale?: number; colour?: string }) => (
  <g transform={`rotate(${turn}) scale(${scale})`}>
    <path d="M-20-62H20V2L13-4L7 2L0-4L-7 2L-13-4L-20 2Z" fill={colour} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
    <path d="M-10-49H10M-10-38H2M-10-27H5" stroke="#8b8b88" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M1-16H11" stroke={RED} strokeWidth="5" strokeLinecap="round" />
  </g>
);

const Phone = () => (
  <g>
    <rect x="-16" y="-52" width="32" height="56" rx="5" fill={INK} stroke={INK} strokeWidth="4" />
    <rect x="-11" y="-45" width="22" height="38" rx="1.5" fill="#bcd6f5" />
    <path d="M-5-38H5V-17L0-20L-5-17Z" fill={PAPER} stroke={INK} strokeWidth="2.5" />
  </g>
);

/** What it does in each place. */
export const POSES = {
  /** Shows the bill that it has just been given. */
  hello: {
    head: -4, earRight: 8, eyes: "glad", mouth: "open",
    armRight: [[198, 150], [200, 112]], armLeft: [[58, 186], [50, 200]],
  },
  send: {
    lean: -4, head: 5, earLeft: -6, earRight: 10, look: [-1, -0.2], mouth: "open",
    armLeft: [[46, 176], [32, 142]], inLeft: <SmallBill turn={-12} />,
    armRight: [[196, 190], [204, 152]], inRight: <Phone />,
    front: <path d="M222 88L232 76M232 100L246 96M206 82L206 66" stroke={RED} strokeWidth="5" strokeLinecap="round" />,
  },
  sum: {
    head: 4, look: [1, -0.3], mouth: "smile", earLeft: -8,
    armRight: [[196, 186], [212, 150]], inRight: <Pen turn={28} />,
    armLeft: [[44, 176], [70, 194]],
  },
  read: { head: 3, look: [0, 1], mouth: "unsure", armLeft: [[50, 186], [86, 206]], armRight: [[196, 180], [172, 206]], inRight: <Pen turn={-50} /> },
  done: {
    up: 14, head: -5, earLeft: -10, earRight: 12, eyes: "glad", mouth: "open",
    armLeft: [[46, 160], [38, 122]], armRight: [[198, 160], [206, 122]], inRight: <Pen turn={16} />,
    legLeft: [[88, 244], [82, 254]], legRight: [[154, 244], [160, 254]],
  },
  check: {
    head: 8, earRight: 14, look: [0.9, 0.5], mouth: "unsure",
    armRight: [[196, 186], [208, 162]], inRight: <Pen turn={62} />, armLeft: [[50, 190], [84, 200]],
  },
  bin: { head: 6, earLeft: 24, earRight: 24, look: [-0.8, 0.9], mouth: "unsure", armLeft: [[48, 176], [34, 196]], inLeft: <SmallBill turn={188} scale={0.8} /> },
  lost: {
    lean: 3, head: -9, earLeft: 26, earRight: 4, look: [0.7, -0.9], mouth: "unsure",
    armRight: [[204, 176], [180, 118]],
    front: <path d="M206 48C206 28 236 30 233 48C231 59 219 58 219 71M219 84V85" fill="none" stroke={RED} strokeWidth="8" strokeLinecap="round" />,
  },
  /** Looks out from behind a computer. */
  web: {
    head: -6, earRight: 12, look: [0.3, 0.6], mouth: "smile", armLeft: [[56, 186], [60, 196]], armRight: [[190, 184], [186, 196]],
    front: (
      <g stroke={INK} strokeWidth="5" strokeLinejoin="round">
        <path d="M44 182H198V268H44Z" fill={PAPER} />
        <path d="M44 182H198V198H44Z" fill={INK} />
        <path d="M60 217H118M60 234H104M60 251H112" stroke="#8b8b88" strokeLinecap="round" />
        <path d="M134 254V236M152 254V216M170 254V226" stroke={RED} strokeWidth="9" />
        <path d="M30 268H212L204 280H38Z" fill={WIRE} />
      </g>
    ),
  },
  /** With as many bills as it can carry. */
  carry: {
    head: -7, earLeft: 10, earRight: 14, look: [0.1, 0.9], mouth: "open", armLeft: [[44, 196], [70, 222]], armRight: [[200, 196], [174, 222]],
    front: (
      <g transform="translate(121 234)">
        <SmallBill turn={-24} colour="#ffe07a" />
        <SmallBill turn={22} colour="#ffc4d0" />
        <SmallBill turn={-3} />
      </g>
    ),
  },
  /** Carries a bill along. */
  walk: {
    lean: 4, earLeft: 14, earRight: 20, look: [1, 0], mouth: "smile",
    armRight: [[190, 190], [206, 176]], inRight: <SmallBill turn={10} scale={0.9} />,
  },
  sleep: { head: 10, earLeft: 30, earRight: 30, eyes: "shut" },
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

/** The character on a web page. What it says stands beside it, so it is silent. */
export const Clip = ({ pose, looksAhead = false, className = "" }: { pose: PoseName; looksAhead?: boolean; className?: string }) => (
  <svg viewBox="-6 -4 262 288" aria-hidden="true" data-clip={pose} className={`clip overflow-visible ${className}`}>
    <ClipFigure {...POSES[pose]} {...(looksAhead && { look: [0, 0] })} />
  </svg>
);
