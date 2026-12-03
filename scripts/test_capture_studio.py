"""수집 UI의 완료 표시·선택·대기열을 임시 데이터/가짜 수집기로 검증한다. 실제 카메라는 열지 않는다."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock
import tkinter as tk
from gesture_inventory import inventory, pending_labels
import importlib.util
spec=importlib.util.spec_from_file_location("capture_studio",Path(__file__).with_name("prepare-gestures.py"))
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
CaptureStudio=module.CaptureStudio


class CaptureStudioTests(unittest.TestCase):
    """손상/부분 데이터와 사용자 재수집 선택이 기존 파일을 변경하지 않는지 검사한다."""

    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.directory=Path(self.temp.name)
        self.root=tk.Tk();self.root.withdraw()
        self.studio=CaptureStudio(self.root,self.directory)

    def tearDown(self):
        self.root.destroy();self.temp.cleanup()

    def clip(self,label,index):
        """유효 형식의 한 구간을 임시 폴더에 저장한다. 분류 품질을 흉내 내지는 않는다."""
        path=self.directory/label/'session'/f'clip_{index:03}.json'
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(json.dumps({'label':label,'sample_count':1,'samples':[{'t_ms':0}]}))
        return path

    def test_inventory_completion_and_corrupt_files(self):
        for i in range(20):self.clip('left_raise',i)
        self.clip('right_raise',0)
        (self.directory/'right_raise/session/clip_099.json').write_text('{bad')
        (self.directory/'right_raise/session/clip_100.tmp.json').write_text('{}')
        rows=inventory(self.directory,['left_raise','right_raise'])
        self.assertEqual(rows,{'left_raise':{'count':20,'invalid':0},'right_raise':{'count':1,'invalid':1}})
        self.assertEqual(pending_labels(rows,20),{'right_raise'})
        self.studio.rows=rows|{k:v for k,v in self.studio.rows.items() if k not in rows}
        self.studio.select_pending()
        self.assertNotIn('left_raise',self.studio.chosen)
        self.assertIn('✓ 완료',self.studio.tree.item('left_raise','values'))

    def test_completed_can_be_selected_without_deleting_data(self):
        path=self.clip('left_raise',0);original=path.read_bytes()
        self.studio.clear_selection();self.studio.current='left_raise';self.studio.toggle_current()
        self.assertEqual(self.studio.chosen,{'left_raise'})
        self.studio.group.set('눈덩이 한 방!');self.studio.filter_rows()
        self.assertEqual(self.studio.chosen,{'left_raise'})
        self.assertEqual(path.read_bytes(),original)

    def test_queue_success_and_cancel(self):
        self.studio.chosen={'right_raise','both_raise'}
        child=Mock();child.poll.return_value=0
        with patch.object(module.subprocess,'Popen',return_value=child) as launch:
            self.studio.collect()
            args=launch.call_args.args[0]
            self.assertEqual(args[args.index('--label')+1],'right_raise')
            self.assertEqual(self.studio.queue,['both_raise'])
            self.studio.poll()
            self.assertNotIn('right_raise',self.studio.chosen)
            self.studio.launch_next()
            child.poll.return_value=2
            self.studio.poll()
            self.assertEqual(self.studio.queue,[])
            self.assertIn('both_raise',self.studio.chosen)

    def test_launch_failure_recovers(self):
        self.studio.chosen={'right_chop'}
        with patch.object(module.subprocess,'Popen',side_effect=OSError('test error')),patch.object(module.messagebox,'showerror') as popup:
            self.studio.collect()
            self.assertIsNone(self.studio.child)
            self.assertTrue(popup.called)
            self.assertEqual(str(self.studio.start['state']),'normal')


if __name__=='__main__':unittest.main()
