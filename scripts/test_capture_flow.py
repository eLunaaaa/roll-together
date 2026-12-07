"""실제 카메라 없이 예시 5개 제한, H 일시정지와 재수집의 데이터 경계를 검증한다."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock
spec=importlib.util.spec_from_file_location('capture',Path(__file__).with_name('record-gestures.py'))
capture=importlib.util.module_from_spec(spec);spec.loader.exec_module(capture)


class CaptureFlowTests(unittest.TestCase):
    """기존 파일을 건드리지 않는 임시 디렉터리에서 반복 수집 순서를 검사한다."""

    def test_first_five_and_retry_same_number(self):
        with tempfile.TemporaryDirectory() as directory:
            session={'guide':capture.BY_LABEL['left_raise'],'requested_count':20,'clip_seconds':3,'label':'left_raise','clips':[]}
            attempts=[]
            def record(*args):
                """6번째 첫 시도에 도움말을 요청해 같은 번호가 재시도되는지 확인한다."""
                number=args[4];attempts.append(number)
                if attempts.count(6)==1 and number==6:raise capture.HelpRequested()
                return {'file':args[2].name,'tracking_ratio':1}
            with patch.object(capture,'wait_to_start'),patch.object(capture,'show_example') as example,patch.object(capture,'countdown') as ready,patch.object(capture,'record_clip',side_effect=record),patch.object(capture,'show_full_example') as help_screen,patch.object(capture,'show_end'):
                capture.collect(None,None,Path(directory),session)
            self.assertEqual([call.args[3] for call in example.call_args_list],list(range(1,6)))
            self.assertEqual(attempts,list(range(1,7))+list(range(6,21)))
            self.assertEqual(len(session['clips']),20)
            self.assertEqual(ready.call_count,21)
            help_screen.assert_called_once()
            self.assertEqual(session['status'],'completed')

    def test_partial_clip_is_not_saved_on_help(self):
        tracker=Mock()
        tracker.read.return_value=(None,{'camera_time':.1,'tracked_joints':6})
        with tempfile.TemporaryDirectory() as directory,patch.object(capture.time,'monotonic',side_effect=[0,0,.1]),patch.object(capture,'show_preview',side_effect=capture.HelpRequested()):
            path=Path(directory)/'clip_001.json'
            with self.assertRaises(capture.HelpRequested):capture.record_clip(None,tracker,path,3,1,20,'left_raise')
            self.assertFalse(path.exists())

    def test_help_key_and_resume(self):
        with patch.object(capture,'preview_image',return_value=None),patch.object(capture.cv2,'imshow'),patch.object(capture.cv2,'waitKey',return_value=ord('h')),patch.object(capture.cv2,'getWindowProperty',return_value=1):
            with self.assertRaises(capture.HelpRequested):capture.show_preview(None,'test')
        with patch.object(capture.cv2,'imshow'),patch.object(capture.cv2,'waitKey',side_effect=[255,32]),patch.object(capture.cv2,'getWindowProperty',return_value=1):
            capture.show_full_example(capture.BY_LABEL['left_raise'])

    def test_help_exit_preserves_finished_clips(self):
        session={'guide':capture.BY_LABEL['left_raise'],'requested_count':20,'clip_seconds':3,'label':'left_raise','clips':[]}
        with tempfile.TemporaryDirectory() as directory,patch.object(capture,'wait_to_start'),patch.object(capture,'show_example',side_effect=capture.HelpRequested()),patch.object(capture,'show_full_example',side_effect=capture.CaptureCancelled()),patch.object(capture,'record_clip') as record:
            capture.collect(None,None,Path(directory),session)
            record.assert_not_called()
            self.assertEqual(session['status'],'cancelled')


if __name__=='__main__':unittest.main()
