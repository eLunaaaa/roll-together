"""전처리 v1/v2 호환성과 필요한 관절의 품질 조건을 합성 좌표로 검증한다."""
import unittest
import numpy as np
from gesture_features import PREPROCESSING,extract_features,feature_names,predict_exported


def clip(tilt=0, elbow_visibility=1):
    """3초 합성 자세를 만든다. 어깨 높이 차이와 팔꿈치 신뢰도를 독립적으로 바꾼다."""
    points=[{'id':i,'x':.6 if i%2 else .4,'y':.4+(tilt if i==12 else .2 if i>=15 else 0),'visibility':elbow_visibility if i in (13,14) else 1} for i in (11,12,13,14,15,16)]
    return {'duration_seconds':3,'samples':[{'t_ms':i*100,'image':points} for i in range(30)]}


class FeatureTests(unittest.TestCase):
    """特徴の次元/符号/旧モデル推論を確認する。学習データや評価セットには触れない。"""

    def test_shapes_and_tilt_sign(self):
        self.assertEqual(extract_features(clip()).shape,(16,))
        settings={**PREPROCESSING,'version':2}
        left=extract_features(clip(-.1),settings);right=extract_features(clip(.1),settings)
        self.assertEqual(left.shape,(22,));self.assertLess(left[16],0);self.assertGreater(right[16],0)

    def test_unused_elbows_do_not_reject_v2(self):
        with self.assertRaises(ValueError):extract_features(clip(elbow_visibility=0))
        self.assertTrue(np.isfinite(extract_features(clip(elbow_visibility=0),{**PREPROCESSING,'version':2})).all())

    def test_exported_inference_both_versions(self):
        for version in (1,2):
            names=feature_names(version);n=len(names)
            model={'schema_version':1,'preprocessing':{**PREPROCESSING,'version':version},'feature_names':names,'mean':[0]*n,'scale':[1]*n,'weights':[[0]*n,[0]*n],'bias':[0,0]}
            np.testing.assert_allclose(predict_exported(model,np.zeros((1,n))),[[.5,.5]])


if __name__=='__main__':unittest.main()
