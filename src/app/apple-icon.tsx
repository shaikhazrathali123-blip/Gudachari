import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';
export const dynamic = 'force-static';

/** The picture on a phone's home screen: a white G on the night of the series. */
export default function Icon() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(160deg, #24405f, #0a0e13)', color: '#fff', fontSize: 140 }}>G</div>,
    size,
  );
}
