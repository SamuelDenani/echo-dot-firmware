# The device itself, compiled straight from core/: the firmware keeps no copy of it.
set(core "${CMAKE_CURRENT_LIST_DIR}/../../../core")

idf_component_register(SRCS "${core}/aro.c" "${core}/aro_light.c" "${core}/aro_sound.c"
                       INCLUDE_DIRS "${core}")
