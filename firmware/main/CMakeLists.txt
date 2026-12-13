idf_component_register(SRCS "main.c" "core_task.c" "audio_task.c" "voice_task.c"
                            "debounce.c" "command_id.c" "pcm.c" "session.c"
                       INCLUDE_DIRS "."
                       PRIV_REQUIRES aro_core esp_driver_gpio esp_driver_i2s esp_psram)
