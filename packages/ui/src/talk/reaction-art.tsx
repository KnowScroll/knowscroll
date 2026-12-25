import type { ReactElement } from 'react';
import { Circle, ClipPath, Defs, Ellipse, G, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { universe } from '@knowscroll/design-tokens';
import type { ReactionKind } from './reaction-kinds';

/**
 * The five reaction drawings of Talk v-3 (D-502), copied from the Round 4 boards. Each is drawn on 48 × 48 and is a
 * shape with a soft light from the top left, an ink edge and one or two white glints, so it stays clear at 16 px.
 *
 * `id` is unique to one drawing on the page. On the web a gradient is found by name in the whole page, so two drawings
 * with one name would share whichever came first, and lose their colour when that one goes.
 */
interface ArtProps {
  readonly id: string;
}

const ink = universe.ink;
const mouth = '#6B1D2A';
const tear = '#5CC8FF';

/** The round yellow face of Mind blown and Ha. */
function FaceLight({ id }: ArtProps) {
  return (
    <RadialGradient id={id} cx="34%" cy="26%" r="82%">
      <Stop offset="0" stopColor="#FFF8B8" />
      <Stop offset="0.42" stopColor="#FFD93B" />
      <Stop offset="1" stopColor="#F39A0E" />
    </RadialGradient>
  );
}

/** A white glint, turned to follow the edge it sits under. */
function Glint(props: {
  readonly x: number;
  readonly y: number;
  readonly wide: number;
  readonly tall: number;
  readonly turn: number;
  readonly opacity: number;
}) {
  return (
    <Ellipse
      cx={props.x}
      cy={props.y}
      rx={props.wide}
      ry={props.tall}
      fill="#FFFFFF"
      opacity={props.opacity}
      transform={`rotate(${String(props.turn)} ${String(props.x)} ${String(props.y)})`}
    />
  );
}

function Spark({ id }: ArtProps) {
  return (
    <>
      <Defs>
        <RadialGradient id={id} cx="42%" cy="36%" r="70%">
          <Stop offset="0" stopColor="#FFFCD8" />
          <Stop offset="0.45" stopColor={universe.focus} />
          <Stop offset="1" stopColor="#FF9F1C" />
        </RadialGradient>
      </Defs>
      <Path
        d="M22 3C23.7 15.6 27.4 19.3 41 23C27.4 26.7 23.7 30.4 22 43C20.3 30.4 16.6 26.7 3 23C16.6 19.3 20.3 15.6 22 3Z"
        fill={`url(#${id})`}
        stroke={ink}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <Glint x={18.5} y={17} wide={2.6} tall={4.8} turn={28} opacity={0.8} />
      <Path
        d="M39 4C39.6 8 40.7 9.2 44.5 10C40.7 10.8 39.6 12 39 16C38.4 12 37.3 10.8 33.5 10C37.3 9.2 38.4 8 39 4Z"
        fill="#FFFFFF"
        stroke={ink}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Circle cx={39} cy={38} r={2.6} fill={universe.focus} stroke={ink} strokeWidth={1.6} />
    </>
  );
}

function MindBlown({ id }: ArtProps) {
  const burst = `${id}-burst`;
  return (
    <>
      <Defs>
        <FaceLight id={id} />
        <RadialGradient id={burst} cx="50%" cy="70%" r="70%">
          <Stop offset="0" stopColor={universe.focus} />
          <Stop offset="0.45" stopColor="#FF8A3D" />
          <Stop offset="1" stopColor="#E8456B" />
        </RadialGradient>
      </Defs>
      <Polygon
        points="24,0.5 27.2,7 34.8,3.7 32.1,10.3 40.6,11.7 33.2,15.3 38.6,20.7 30,19.7 29.8,26.7 24,21.5 18.2,26.7 18,19.7 9.4,20.8 14.8,15.3 7.4,11.7 15.9,10.3 13.2,3.7 20.8,7"
        fill={`url(#${burst})`}
        stroke={ink}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      <Circle cx={24} cy={29} r={17} fill={`url(#${id})`} stroke={ink} strokeWidth={2.4} />
      <Ellipse cx={17.5} cy={27} rx={4.3} ry={4.8} fill="#FFFFFF" stroke={ink} strokeWidth={1.8} />
      <Ellipse cx={30.5} cy={27} rx={4.3} ry={4.8} fill="#FFFFFF" stroke={ink} strokeWidth={1.8} />
      <Circle cx={18} cy={27.6} r={2} fill={ink} />
      <Circle cx={30} cy={27.6} r={2} fill={ink} />
      <Ellipse cx={24} cy={37.6} rx={3.6} ry={4.2} fill={mouth} stroke={ink} strokeWidth={1.8} />
      <Glint x={15.5} y={19.5} wide={4.6} tall={2.3} turn={-30} opacity={0.72} />
    </>
  );
}

const laugh = 'M12.5 27.5h23a11.5 10.8 0 0 1-23 0z';

function Ha({ id }: ArtProps) {
  const inside = `${id}-mouth`;
  return (
    <>
      <Defs>
        <FaceLight id={id} />
        <ClipPath id={inside}>
          <Path d={laugh} />
        </ClipPath>
      </Defs>
      <Circle cx={24} cy={25} r={19.5} fill={`url(#${id})`} stroke={ink} strokeWidth={2.4} />
      <Path
        d="M13 17.5l5.6 3.3-5.6 3.3M35 17.5l-5.6 3.3 5.6 3.3"
        fill="none"
        stroke={ink}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <G clipPath={`url(#${inside})`}>
        <Rect x={10} y={26} width={28} height={16} fill={mouth} />
        <Rect x={12} y={27.5} width={24} height={3.6} fill="#FFFFFF" />
        <Ellipse cx={24} cy={38.6} rx={7.2} ry={4.4} fill="#FF6F7D" />
      </G>
      <Path d={laugh} fill="none" stroke={ink} strokeWidth={2.2} strokeLinejoin="round" />
      <Path
        d="M6.2 21.5c-2.2 3.2-3.3 5.4-3.3 7a3.3 3.3 0 0 0 6.6 0c0-1.6-1.1-3.8-3.3-7z"
        fill={tear}
        stroke={ink}
        strokeWidth={1.7}
      />
      <Path
        d="M41.8 21.5c2.2 3.2 3.3 5.4 3.3 7a3.3 3.3 0 0 1-6.6 0c0-1.6 1.1-3.8 3.3-7z"
        fill={tear}
        stroke={ink}
        strokeWidth={1.7}
      />
      <Glint x={16.5} y={12.5} wide={5.6} tall={2.8} turn={-30} opacity={0.72} />
    </>
  );
}

function Heart({ id }: ArtProps) {
  return (
    <>
      <Defs>
        <RadialGradient id={id} cx="34%" cy="28%" r="80%">
          <Stop offset="0" stopColor="#FFA3AE" />
          <Stop offset="0.45" stopColor="#FF2D55" />
          <Stop offset="1" stopColor="#B8002F" />
        </RadialGradient>
      </Defs>
      <Path
        d="M24 42.5C24 42.5 4 30.8 4 17.6 4 11.4 8.8 7 14.6 7c4 0 7.5 2.2 9.4 5.5C25.9 9.2 29.4 7 33.4 7 39.2 7 44 11.4 44 17.6 44 30.8 24 42.5 24 42.5Z"
        fill={`url(#${id})`}
        stroke={ink}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <Glint x={13} y={15} wide={5.2} tall={2.8} turn={-42} opacity={0.78} />
      <Circle cx={19.6} cy={11.4} r={1.5} fill="#FFFFFF" opacity={0.85} />
    </>
  );
}

function Question({ id }: ArtProps) {
  return (
    <>
      <Defs>
        <RadialGradient id={id} cx="34%" cy="26%" r="82%">
          <Stop offset="0" stopColor="#A8B5FF" />
          <Stop offset="0.45" stopColor="#3D57F0" />
          <Stop offset="1" stopColor="#1A2BA8" />
        </RadialGradient>
      </Defs>
      <Path
        d="M24 4.5c10.8 0 19.5 7.9 19.5 17.6S34.8 39.7 24 39.7c-2.3 0-4.5-.4-6.6-1L7.5 43.5l2.8-8C6.8 32.3 4.5 27.5 4.5 22.1 4.5 12.4 13.2 4.5 24 4.5z"
        fill={`url(#${id})`}
        stroke={ink}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <Path
        d="M18.6 17.4a5.6 5.6 0 1 1 10 3.5c-1.6 1.4-3.7 2.3-3.7 5.2"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={3.8}
        strokeLinecap="round"
      />
      <Circle cx={24.9} cy={31.6} r={2.4} fill="#FFFFFF" />
      <Glint x={14} y={12.5} wide={5} tall={2.4} turn={-32} opacity={0.55} />
    </>
  );
}

export const reactionArt: Readonly<Record<ReactionKind, (props: ArtProps) => ReactElement>> = {
  spark: Spark,
  mind_blown: MindBlown,
  ha: Ha,
  heart: Heart,
  question: Question,
};
