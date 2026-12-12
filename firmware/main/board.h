/*
 * Pin map for an ESP32-S3-DevKitC-1 (N16R8). The wiring table on the site is read from this
 * file, so a pin changed here is a pin changed there.
 * Avoided on purpose: 0/3/45/46 (strapping), 19/20 (USB), 26-37 (flash and octal PSRAM), 43/44 (UART0).
 */
#ifndef ARO_BOARD_H
#define ARO_BOARD_H

#define ARO_PIN_RING_DATA 8 /* WS2812B ring: DIN */
#define ARO_PIN_MIC_BCLK 5 /* INMP441: SCK */
#define ARO_PIN_MIC_WS 4 /* INMP441: WS */
#define ARO_PIN_MIC_DATA 6 /* INMP441: SD */
#define ARO_PIN_AMP_BCLK 15 /* MAX98357A: BCLK */
#define ARO_PIN_AMP_WS 16 /* MAX98357A: LRC */
#define ARO_PIN_AMP_DATA 7 /* MAX98357A: DIN */
#define ARO_PIN_BTN_ACTION 9 /* button to GND: action */
#define ARO_PIN_BTN_MUTE 10 /* button to GND: microphone off */
#define ARO_PIN_BTN_VOL_UP 11 /* button to GND: volume up */
#define ARO_PIN_BTN_VOL_DOWN 12 /* button to GND: volume down */

#endif
