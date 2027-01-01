import { memo, useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import type { DrawingProps } from './drawing-props';
import type { Paint, Shape } from './shapes';
import { useFrames } from './use-frames';

function Gradient({ id, paint }: { readonly id: string; readonly paint: Exclude<Paint, { readonly colour: string }> }) {
  const stops = paint.stops.map(([offset, colour, alpha]) => (
    <Stop key={offset} offset={offset} stopColor={colour} stopOpacity={alpha} />
  ));
  if ('radius' in paint)
    return (
      <RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={paint.centre[0]} cy={paint.centre[1]} r={paint.radius}>
        {stops}
      </RadialGradient>
    );
  return (
    <LinearGradient
      id={id}
      gradientUnits="userSpaceOnUse"
      x1={paint.from[0]}
      y1={paint.from[1]}
      x2={paint.to[0]}
      y2={paint.to[1]}
    >
      {stops}
    </LinearGradient>
  );
}

const styleOf = (paint: Paint, id: string) =>
  'colour' in paint ? { colour: paint.colour, alpha: paint.alpha ?? 1 } : { colour: `url(#${id})`, alpha: 1 };

const Dot = memo(function Dot({ x, y, r, colour, alpha }: Omit<Extract<Shape, { readonly kind: 'dot' }>, 'kind'>) {
  return <Circle cx={x} cy={y} r={r} fill={colour} fillOpacity={alpha} />;
});

function Drawn({ shape, id }: { readonly shape: Shape; readonly id: string }) {
  switch (shape.kind) {
    case 'path': {
      const { d, fill, stroke } = shape;
      const inside = fill && styleOf(fill, `${id}f`);
      const edge = stroke && styleOf(stroke.paint, `${id}s`);
      return (
        <>
          <Defs>
            {fill === undefined || 'colour' in fill ? null : <Gradient id={`${id}f`} paint={fill} />}
            {stroke === undefined || 'colour' in stroke.paint ? null : <Gradient id={`${id}s`} paint={stroke.paint} />}
          </Defs>
          <Path
            d={d}
            fill={inside?.colour ?? 'none'}
            fillOpacity={inside?.alpha}
            stroke={edge?.colour}
            strokeOpacity={edge?.alpha}
            strokeWidth={stroke?.width}
          />
        </>
      );
    }
    case 'dot':
      // A star that has hardly changed is not drawn again.
      return (
        <Dot x={shape.x} y={shape.y} r={shape.r} colour={shape.colour} alpha={Math.round(shape.alpha * 10) / 10} />
      );
    case 'group': {
      const { at, within, shapes } = shape;
      return (
        <>
          {within === undefined ? null : (
            <Defs>
              <ClipPath id={`${id}c`}>
                <Path d={within} />
              </ClipPath>
            </Defs>
          )}
          <G
            {...(within === undefined ? {} : { clipPath: `url(#${id}c)` })}
            {...(at === undefined ? {} : { x: at.x, y: at.y, rotation: (at.turn * 180) / Math.PI, scale: at.scale })}
          >
            {shapes.map((inner, index) => (
              <Drawn key={index} shape={inner} id={`${id}-${String(index)}`} />
            ))}
          </G>
        </>
      );
    }
  }
}

/** The drawing as SVG, which fills its parent. Decorative: the words say what it shows. */
export function Drawing({ draw, running }: DrawingProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [shapes, setShapes] = useState<readonly Shape[]>([]);
  const frame = useCallback(
    (seconds: number) => {
      if (size.width > 0) setShapes(draw(seconds, size.width, size.height));
    },
    [draw, size],
  );
  useFrames(running, frame);
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      testID="coming-drawing"
      style={StyleSheet.absoluteFill}
      onLayout={({ nativeEvent: { layout } }) => {
        setSize({ width: layout.width, height: layout.height });
        setShapes(draw(0, layout.width, layout.height));
      }}
    >
      <Svg width={size.width} height={size.height}>
        {shapes.map((shape, index) => (
          <Drawn key={index} shape={shape} id={`d${String(index)}`} />
        ))}
      </Svg>
    </View>
  );
}
