import { type Camera, circle, isFacing, type Plane, type Point, pathOf, rectangle } from "./space.ts";

const WIDTH = 200;
const HEIGHT = 128;
const GAP = 8;
const EDGE = 9;
const DEPTH = 110;
const LEFT = -WIDTH / 2 + EDGE;
const TOP = -HEIGHT / 2 + EDGE;
const INNER_WIDTH = WIDTH - 2 * EDGE;
const INNER_HEIGHT = HEIGHT - 2 * EDGE;
const DOOR_THICKNESS = 7;
const COIN = 33;
const COIN_THICKNESS = 7;

const wallAt =
  (z: number): Plane =>
  (x, y) => [x, y, z];

/** What every letterbox has on its front, measured from the middle of the box. */
const front = (plane: Plane) => ({
  slot: rectangle(plane, [-36, -30, 72, 6], 3),
  plate: rectangle(plane, [-36, 6, 72, 20], 2),
  lock: circle(plane, 68, 16, 6, 16),
});

const COLUMNS = [-2, -1, 0, 1, 2];
const ROWS = [-3, -2, -1, 0, 1, 2, 3];

/** All the other letterboxes, as one path. */
export const neighbours = (camera: Camera) =>
  COLUMNS.flatMap((column) => ROWS.map((row) => [column, row] as const))
    .filter(([column, row]) => column !== 0 || row !== 0)
    .flatMap(([column, row]) => {
      const plane: Plane = (x, y) => [x + column * (WIDTH + GAP), y + row * (HEIGHT + GAP), 0];
      const { slot, plate, lock } = front(plane);
      return [rectangle(plane, [-WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT], 9), slot, plate, lock];
    })
    .map((points) => pathOf(points, camera))
    .join("");

/** The open letterbox without its door: its rim, the hole in it, and the walls behind the hole. */
export function box(camera: Camera) {
  const right = LEFT + INNER_WIDTH;
  const bottom = TOP + INNER_HEIGHT;
  const path = (points: Point[]) => pathOf(points, camera);
  return {
    rim: path(rectangle(wallAt(0), [-WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT], 9)),
    hole: path(rectangle(wallAt(0), [LEFT, TOP, INNER_WIDTH, INNER_HEIGHT])),
    back: path(rectangle(wallAt(-DEPTH), [LEFT, TOP, INNER_WIDTH, INNER_HEIGHT])),
    corners: [
      [LEFT, TOP],
      [right, TOP],
      [right, bottom],
      [LEFT, bottom],
    ]
      .map(([x = 0, y = 0]) =>
        pathOf(
          [
            [x, y, 0],
            [x, y, -DEPTH],
          ],
          camera,
          false,
        ),
      )
      .join(""),
  };
}

/** The door, hinged on its left. Only the faces that can be seen, in the order to draw them. */
export function door(degrees: number, camera: Camera) {
  const angle = (degrees * Math.PI) / 180;
  /** A place on the door: along it from the hinge, down, and out of its front. */
  const at = (along: number, y: number, out: number): Point => [
    LEFT + along * Math.cos(angle) - out * Math.sin(angle),
    y,
    along * Math.sin(angle) + out * Math.cos(angle),
  ];
  const outside: Plane = (x, y) => at(x - LEFT, y, DOOR_THICKNESS);
  const inside: Plane = (x, y) => at(LEFT + INNER_WIDTH - x, y, 0);
  const size = [LEFT, TOP, INNER_WIDTH, INNER_HEIGHT] as const;
  const bottom = TOP + INNER_HEIGHT;
  const { slot, plate, lock } = front(outside);
  const faces: { face: Point[]; details: Point[][] }[] = [
    { face: rectangle(outside, size, 4), details: [slot, plate, lock] },
    {
      face: rectangle(inside, size, 4),
      details: [rectangle(inside, [LEFT + 9, TOP + 9, INNER_WIDTH - 18, INNER_HEIGHT - 18], 3)],
    },
    {
      face: [
        at(INNER_WIDTH, TOP, DOOR_THICKNESS),
        at(INNER_WIDTH, TOP, 0),
        at(INNER_WIDTH, bottom, 0),
        at(INNER_WIDTH, bottom, DOOR_THICKNESS),
      ],
      details: [],
    },
    {
      face: [
        at(0, TOP, 0),
        at(INNER_WIDTH, TOP, 0),
        at(INNER_WIDTH, TOP, DOOR_THICKNESS),
        at(0, TOP, DOOR_THICKNESS),
      ],
      details: [],
    },
  ];
  return faces
    .filter(({ face }) => isFacing(face, camera))
    .map(({ face, details }) => ({
      face: pathOf(face, camera),
      details: details.map((points) => pathOf(points, camera)).join(""),
    }));
}

/** The S of the dollar sign, as an unbroken line through the middle of the coin. */
const DOLLAR = Array.from({ length: 25 }, (_, step) => {
  const isUpper = step <= 12;
  const angle = ((isUpper ? -30 - step * 20 : -90 + (step - 12) * 20) * Math.PI) / 180;
  return [8.5 * Math.cos(angle), (isUpper ? -6.5 : 6.5) + 6.5 * Math.sin(angle)] as const;
});

const mix = (a: number, b: number, part: number) => a + (b - a) * part;
/** A bent way through the room: from one point to another, pulled towards a third. */
const along = (from: Point, over: Point, to: Point, part: number): Point => {
  const step = (axis: 0 | 1 | 2) =>
    mix(mix(from[axis], over[axis], part), mix(over[axis], to[axis], part), part);
  return [step(0), step(1), step(2)];
};

const START: Point = [230, -190, 260];
const INSIDE: Point = [14, TOP + INNER_HEIGHT - COIN, -52];
const TOUCHING: Point = [22, 0, 16];
const DROPPED: Point = [132, 66, 110];

/** Where the coin is: on its way in (0 to 1), or refused by the door (1) and dropped in front of it (2). */
export function coinPlace(arrived: number, refused: number) {
  if (refused > 0.02) {
    return refused < 1
      ? { middle: along(START, [120, -60, 160], TOUCHING, refused), turn: (1 - refused) * 3 }
      : { middle: along(TOUCHING, [110, -60, 130], DROPPED, refused - 1), turn: (refused - 1) * 0.7 };
  }
  return { middle: along(START, [60, -60, 170], INSIDE, arrived), turn: (1 - arrived) * 4 };
}

export function coin({ middle: [x, y, z], turn }: ReturnType<typeof coinPlace>, camera: Camera) {
  const side = Math.cos(turn - camera.yaw) < 0 ? -1 : 1;
  const plane =
    (out: number): Plane =>
    (across, down) => [
      x + across * side * Math.cos(turn) - out * side * Math.sin(turn),
      y + down,
      z + across * side * Math.sin(turn) + out * side * Math.cos(turn),
    ];
  const face = plane(COIN_THICKNESS / 2);
  const stroke = (from: number, to: number) => pathOf([face(0, from), face(0, to)], camera, false);
  return {
    isInside: z < 0,
    back: pathOf(circle(plane(-COIN_THICKNESS / 2), 0, 0, COIN), camera),
    face: pathOf(circle(face, 0, 0, COIN), camera),
    ring: pathOf(circle(face, 0, 0, COIN - 6), camera),
    sign:
      pathOf(
        DOLLAR.map(([across, down]) => face(across, down)),
        camera,
        false,
      ) +
      stroke(-18, -13) +
      stroke(13, 18),
  };
}
