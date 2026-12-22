"""Render a local FluidSynth soundfont for the optional second piano test."""
import ctypes as c
from ctypes.util import find_library
import os
from pathlib import Path
import sys

bright = sys.argv[3:] == ['bright']
if len(sys.argv) != 3 and not bright:
    raise SystemExit('Usage: python3 tools/render-validation-piano.py SOUNDFONT.sf2 OUTPUT_DIR [bright]')
out = Path(sys.argv[2])
out.mkdir(exist_ok=True, parents=True)
lib = c.CDLL(find_library('fluidsynth'))
ptr = c.c_void_p
integer = c.c_int


def bind(name, result, *args):
    fn = getattr(lib, name)
    fn.restype = result
    fn.argtypes = args
    return fn


settings = bind('new_fluid_settings', ptr)()
set_int = bind('fluid_settings_setint', integer, ptr, c.c_char_p, integer)
set_rate = bind('fluid_settings_setnum', integer, ptr, c.c_char_p, c.c_double)
set_rate(settings, b'synth.sample-rate', 44100)
set_int(settings, b'synth.chorus.active', 0)
set_int(settings, b'synth.reverb.active', 0)
synth = bind('new_fluid_synth', ptr, ptr)(settings)
load = bind('fluid_synth_sfload', integer, ptr, c.c_char_p, integer)
stop = bind('fluid_synth_all_sounds_off', integer, ptr, integer)
play = bind('fluid_synth_noteon', integer, ptr, integer, integer, integer)
render = bind('fluid_synth_write_float', integer, ptr, integer, ptr, integer, integer, ptr, integer, integer)
try:
    if load(synth, os.fsencode(sys.argv[1]), 1) < 0:
        raise RuntimeError('Could not open soundfont')
    if bright:
        select = bind('fluid_synth_program_change', integer, ptr, integer, integer)
        if select(synth, 0, 1):
            raise RuntimeError('No bright piano preset')
    length = 44100 * 2
    left = (c.c_float * length)()
    right = (c.c_float * length)()
    for note in range(36, 80):
        stop(synth, 0)
        if play(synth, 0, note, 72 if bright else 86) or render(synth, length, left, 0, 1, right, 0, 1):
            raise RuntimeError(f'Failed to render key {note}')
        (out / f'{note}.raw').write_bytes(bytes(left))
finally:
    bind('delete_fluid_synth', None, ptr)(synth)
    bind('delete_fluid_settings', None, ptr)(settings)
