/** A point in front of the wall: right, down, and towards the viewer. */
export type Point = readonly [x: number, y: number, z: number];

export interface Camera {
  yaw: number;
  pitch: number;
}

const DISTANCE = 900;
/** The middle of the drawing, which is 400 by 400. */
const MIDDLE = 200;

function project([x, y, z]: Point, { yaw, pitch }: Camera): [number, number] {
  const across = x * Math.cos(yaw) + z * Math.sin(yaw);
  const near = z * Math.cos(yaw) - x * Math.sin(yaw);
  const down = y * Math.cos(pitch) - near * Math.sin(pitch);
  const scale = DISTANCE / (DISTANCE - (y * Math.sin(pitch) + near * Math.cos(pitch)));
  return [MIDDLE + across * scale, MIDDLE + down * scale];
}

export function pathOf(points: Point[], camera: Camera, isClosed = true): string {
  const flat = points.map((point) =>
    project(point, camera)
      .map((value) => value.toFixed(1))
      .join(" "),
  );
  return `M${flat.join("L")}${isClosed ? "Z" : ""}`;
}

/** Whether a face shows its front. Its points go clockwise when seen from there. */
export function isFacing(points: Point[], camera: Camera): boolean {
  const flat = points.map((point) => project(point, camera));
  const area = flat.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = flat[(index + 1) % flat.length] ?? [x, y];
    return sum + x * nextY - nextX * y;
  }, 0);
  return area > 0;
}

/** A flat place to draw on: a rectangle in it becomes points in the room. */
export type Plane = (x: number, y: number) => Point;

const CORNER_STEPS = 5;

/** A rectangle with round corners, clockwise from its top left. */
export function rectangle(
  plane: Plane,
  [x, y, width, height]: readonly [x: number, y: number, width: number, height: number],
  radius = 0,
): Point[] {
  const corners = [
    [x + radius, y + radius, 180],
    [x + width - radius, y + radius, 270],
    [x + width - radius, y + height - radius, 0],
    [x + radius, y + height - radius, 90],
  ] as const;
  const steps = radius === 0 ? 0 : CORNER_STEPS;
  return corners.flatMap(([middleX, middleY, start]) =>
    Array.from({ length: steps + 1 }, (_, step) => {
      const angle = ((start + (steps && (90 * step) / steps)) * Math.PI) / 180;
      return plane(middleX + radius * Math.cos(angle), middleY + radius * Math.sin(angle));
    }),
  );
}

export const circle = (plane: Plane, x: number, y: number, radius: number, steps = 40): Point[] =>
  Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * 2 * Math.PI;
    return plane(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
  });
