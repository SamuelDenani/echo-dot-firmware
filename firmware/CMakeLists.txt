cmake_minimum_required(VERSION 3.16)

include($ENV{IDF_PATH}/tools/cmake/project.cmake)
# Build only main and what it requires, as the ESP-IDF project template does.
idf_build_set_property(MINIMAL_BUILD ON)
# The version comes from version.txt: ESP-IDF reads it into the image, build.sh into the manifest.
project(aro)
