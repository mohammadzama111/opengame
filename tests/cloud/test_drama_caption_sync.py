"""Offline tests for source-audio timing. Run with python3 -I -B."""
import importlib.util
from pathlib import Path
import re
import unittest

import numpy as np

SERVICE = Path(__file__).resolve().parents[2] / 'src/services'
SPEC = importlib.util.spec_from_file_location('adapter', SERVICE / 'commerce-dialogue/finish_adapter.py')
adapter = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(adapter)
RATE = adapter.template.RATE


def recording(duration, *regions, noise=.001):
    t = np.arange(round(RATE * duration)) / RATE
    mono = np.random.default_rng(1).normal(0, noise, len(t))
    for start, stop, loudness in regions:
        mono += ((t >= start) & (t < stop)) * loudness * np.sin(2 * np.pi * 540 * t)
    return np.stack([mono, -mono], axis=1).astype(np.float32)


class CaptionSyncTests(unittest.TestCase):
    def test_gaps_and_foley_do_not_belong_to_adjacent_speakers(self):
        voice = recording(6, (.46, 2.04, .2), (2.72, 2.78, .3), (3.2, 3.4, .02), (4.12, 5.64, .16))
        saved = voice.copy()
        cues = [(8.08, 11, '看看花瓣'), (11, 14, '这么柔软')]
        left, right = adapter.align_scene(cues, voice, 8)
        np.testing.assert_array_equal(voice, saved)
        self.assertAlmostEqual(left[0], 8.46, delta=.11)
        self.assertAlmostEqual(left[1], 10.04, delta=.16)
        self.assertAlmostEqual(right[0], 12.12, delta=.11)
        self.assertAlmostEqual(right[1], 13.64, delta=.16)
        self.assertEqual([left[2], right[2]], [c[2] for c in cues])

    def test_varying_rates_and_nonzero_offsets_remain_within_each_scene(self):
        for rate in (.7, 1, 1.35):
            with self.subTest(rate=rate):
                regions = [(.1, .96), (1.32, 2.55), (2.9, 3.9)]
                voice = recording(5 * rate, *((a * rate, b * rate, .17) for a, b in regions))
                phrases = ['First test', 'Open this box', 'It fits']
                cues = [(7.08 + i * 1.55 * rate, 7.08 + (i+1) * 1.55 * rate, text)
                        for i, text in enumerate(phrases)]
                actual = adapter.align_scene(cues, voice, 7)
                self.assertEqual([row[2] for row in actual], phrases)
                previous = 7
                for (start, end, _), (a, b) in zip(actual, regions):
                    self.assertTrue(previous <= start < end <= 7 + 5 * rate)
                    self.assertAlmostEqual(start, 7 + rate * a, delta=.11)
                    self.assertAlmostEqual(end, 7 + rate * b, delta=.16)
                    previous = end

    def test_fallback_on_silence_bed_noise_sparse_effects_and_impossible_displacement(self):
        cues = [(.08, 1, 'Hello'), (1, 5, 'there')]
        for pcm in (recording(5, noise=0), recording(5, noise=.05),
                    recording(5, (1.5, 1.6, .3)), recording(5, (3, 5, .16))):
            self.assertEqual(adapter.align_scene(cues, pcm, 0), cues)
            self.assertEqual(adapter.align_scene([], pcm, 0), [])

    def test_promotional_terms_are_literal_and_survive_a_caption_break(self):
        for text, terms in [
            ('今天我们给大家送一元购福利活动，先来看看吧。', ['一元购']),
            ('超级幸运儿还能1分钱不花，免费送到家。', ['1分钱不花']),
            ('每一位顾客都能免费试用A+B套装，限时优惠。', ['A+B', '[', '(.*)']),
        ]:
            with self.subTest(text=text):
                rows = adapter._protected_chunks(text, terms)
                self.assertTrue(any(terms[0] in row for row in rows))
                self.assertTrue(all(row[0] not in adapter.template.PUNCT for row in rows))
                self.assertTrue(all(adapter.template._units(row) <= 12.3 for row in rows))
                self.assertEqual(re.sub(r'\W', '', ''.join(rows)), re.sub(r'\W', '', text))


if __name__ == '__main__':
    unittest.main()
