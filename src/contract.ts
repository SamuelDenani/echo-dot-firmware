/* The numbers the device, the page, the app and the hub all agree on. They mirror core/aro.h, and
   firmware.test.ts fails if the two ever drift. Kept apart from the WebAssembly loader so that code
   which only needs the vocabulary (the hub, in Node) does not have to load a browser module. */
export const LED_COUNT = 12;

export const Button = { Action: 0, Mute: 1, VolUp: 2, VolDown: 3 } as const;
export type Button = (typeof Button)[keyof typeof Button];

export const Mode = { Boot: 0, Idle: 1, Listening: 2, Thinking: 3, Alarm: 4 } as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

export const Intent = {
  Unknown: 0,
  Stop: 1,
  TimerSet: 2,
  TimerCancel: 3,
  VolumeSet: 4,
  VolumeUp: 5,
  VolumeDown: 6,
  LampOn: 7,
  LampOff: 8,
  LampColor: 9,
} as const;
export type Intent = (typeof Intent)[keyof typeof Intent];

export const Sound = {
  None: 0,
  Boot: 1,
  Wake: 2,
  End: 3,
  Confirm: 4,
  Error: 5,
  Volume: 6,
  MuteOn: 7,
  MuteOff: 8,
  Alarm: 9,
} as const;
export type Sound = (typeof Sound)[keyof typeof Sound];
