// Male walker avatar drawn in the same flat, outlined style as the existing female
// PNG (assets/wari/walker.png): same 171x420 box, no flag, both arms hanging down,
// same walking bob/sway animation.
import React from "react";
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from "react-native-svg";

const OUT = "#2B2B2B";
const SKIN = "#E7B58B", SKIN_D = "#D9A377", HAIR = "#B9BDC2", CREAM = "#F7F0E1", CREAM_D = "#EADFC8";
const SAFFRON = "#E8871E", GREEN = "#1E5B43", BROWN = "#8B5A2B";

export default function MaleAvatar({ width = 171, height = 420, phase = 0, walking = false, style }) {
  const swing = walking ? Math.sin(phase) : 0;
  const leg = (side) => {
    const lift = walking ? Math.max(0, swing * side) * 5 : 0;
    const dx = walking ? swing * side * 5 : 0;
    return (
      <G key={"leg" + side} transform={`translate(${85 + side * 17 + dx}, 0)`}>
        <Rect x={-9} y={348 - lift} width={18} height={46} rx={8} fill={SKIN} stroke={OUT} strokeWidth={3} />
        <Rect x={-16} y={390 - lift} width={32} height={13} rx={6} fill={BROWN} stroke={OUT} strokeWidth={3} />
        <Line x1={-10} y1={392 - lift} x2={4} y2={400 - lift} stroke="#5E3B1A" strokeWidth={2.5} />
        <Line x1={10} y1={392 - lift} x2={-4} y2={400 - lift} stroke="#5E3B1A" strokeWidth={2.5} />
      </G>
    );
  };
  const arm = (side) => {
    const deg = walking ? -swing * side * 4 : 0;
    return (
      <G key={"arm" + side} transform={`translate(${85 + side * 36}, 158) rotate(${deg})`}>
        <Rect x={-11} y={-4} width={22} height={62} rx={10} fill={CREAM} stroke={OUT} strokeWidth={3} />
        <Rect x={-9} y={54} width={18} height={46} rx={8} fill={SKIN} stroke={OUT} strokeWidth={3} />
        <Ellipse cx={0} cy={108} rx={10} ry={12} fill={SKIN} stroke={OUT} strokeWidth={3} />
      </G>
    );
  };
  return (
    <Svg width={width} height={height} viewBox="0 0 171 420" style={style}>
      <Ellipse cx={85} cy={408} rx={40} ry={8} fill="rgba(0,0,0,0.12)" />
      {leg(-1)}
      {leg(1)}
      {/* dhoti */}
      <Path d="M48 262 L123 262 Q132 320 118 362 Q85 372 52 362 Q38 320 48 262 Z" fill={CREAM} stroke={OUT} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M52 352 Q85 362 118 352" stroke={SAFFRON} strokeWidth={6} fill="none" strokeLinecap="round" />
      <Path d="M85 270 L85 344 M66 282 Q62 320 68 348 M104 282 Q108 320 102 348" stroke="#C9BBA0" strokeWidth={2} fill="none" />
      {arm(-1)}
      {arm(1)}
      {/* kurta torso */}
      <Path d="M52 150 Q85 138 118 150 Q126 200 122 268 L48 268 Q44 200 52 150 Z" fill={CREAM} stroke={OUT} strokeWidth={3} strokeLinejoin="round" />
      <Line x1={85} y1={148} x2={85} y2={262} stroke={CREAM_D} strokeWidth={2.5} />
      {[172, 196, 220, 244].map((y) => <Circle key={y} cx={85} cy={y} r={3} fill={SAFFRON} />)}
      {/* green shawl over one shoulder */}
      <Path d="M112 146 Q132 160 128 205 L112 262 L92 262 L106 200 Q108 168 100 148 Z" fill={GREEN} stroke={OUT} strokeWidth={3} strokeLinejoin="round" />
      <Line x1={112} y1={262} x2={128} y2={205} stroke={SAFFRON} strokeWidth={4} />
      {/* neck + head */}
      <Rect x={74} y={128} width={22} height={26} rx={8} fill={SKIN_D} stroke={OUT} strokeWidth={3} />
      <Ellipse cx={85} cy={100} rx={33} ry={37} fill={SKIN} stroke={OUT} strokeWidth={3} />
      <Ellipse cx={52} cy={104} rx={6} ry={9} fill={SKIN} stroke={OUT} strokeWidth={3} />
      <Ellipse cx={118} cy={104} rx={6} ry={9} fill={SKIN} stroke={OUT} strokeWidth={3} />
      <Path d="M52 98 Q50 58 85 56 Q120 58 118 98 Q108 78 85 78 Q62 78 52 98 Z" fill={HAIR} stroke={OUT} strokeWidth={3} strokeLinejoin="round" />
      <Ellipse cx={55} cy={92} rx={6} ry={12} fill={HAIR} stroke={OUT} strokeWidth={3} />
      <Ellipse cx={115} cy={92} rx={6} ry={12} fill={HAIR} stroke={OUT} strokeWidth={3} />
      <Path d="M67 94 Q73 90 79 93 M103 94 Q97 90 91 93" stroke="#6B6F75" strokeWidth={3} fill="none" strokeLinecap="round" />
      <Circle cx={73} cy={103} r={3.2} fill={OUT} />
      <Circle cx={97} cy={103} r={3.2} fill={OUT} />
      <Path d="M85 104 Q82 114 86 115" stroke={OUT} strokeWidth={2.5} fill="none" strokeLinecap="round" />
      <Path d="M70 121 Q85 112 100 121 Q85 124 70 121 Z" fill={HAIR} stroke={OUT} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M76 127 Q85 134 94 127" stroke={OUT} strokeWidth={2.5} fill="none" strokeLinecap="round" />
    </Svg>
  );
}
