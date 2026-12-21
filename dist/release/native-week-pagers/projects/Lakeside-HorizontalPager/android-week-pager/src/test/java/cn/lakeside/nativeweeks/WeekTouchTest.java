package cn.lakeside.nativeweeks;

import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Looper;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.widget.FrameLayout;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 30, manifest = Config.NONE)
public class WeekTouchTest {
    private WeekLayer layer;
    private TestFront front;
    private Method dispatch;
    private long downTime;
    private final int[] origin = new int[2];
    private final List<Integer> actions = new ArrayList<>();

    private static class TestFront extends WebView {
        ValueCallback<String> answer;
        final List<String> calls = new ArrayList<>();
        TestFront(Context context) { super(context); }
        @Override public void evaluateJavascript(String js, ValueCallback<String> result) {
            if (js.contains(".canEdit(")) answer = result;
            else calls.add(js);
        }
    }
    private static Field field(String name) throws Exception {
        Field field = WeekLayer.class.getDeclaredField(name);
        field.setAccessible(true);
        return field;
    }
    @Before public void attach() throws Exception {
        Activity activity = Robolectric.buildActivity(Activity.class).setup().get();
        FrameLayout host = new FrameLayout(activity);
        front = new TestFront(activity);
        host.addView(front, new FrameLayout.LayoutParams(400, 600));
        activity.setContentView(host);
        Constructor<WeekLayer> ctor = WeekLayer.class.getDeclaredConstructor(Activity.class, WebView.class, String.class);
        ctor.setAccessible(true);
        layer = ctor.newInstance(activity, front, "test");
        field("active").set(null, layer);
        field("model").set(layer, new JSONObject().put("visible", true).put("grid", true).put("cssWidth", 400));
        FrameLayout box = (FrameLayout)field("box").get(layer);
        View receiver = new View(activity);
        receiver.setOnTouchListener((v,e) -> { actions.add(e.getAction()); return true; });
        box.addView(receiver);
        box.setLayoutParams(new FrameLayout.LayoutParams(400, 600));
        int w = View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY);
        int h = View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY);
        host.measure(w, h);
        host.layout(0, 0, 400, 600);
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(100, TimeUnit.MILLISECONDS);
        box.getLocationOnScreen(origin);
        dispatch = WeekLayer.class.getDeclaredMethod("dispatchPagerTouch", MotionEvent.class);
        dispatch.setAccessible(true);
        downTime = SystemClock.uptimeMillis();
    }
    @After public void detach() throws Exception { field("active").set(null, null); }
    @Test public void mondayRolloverKeepsTheBrowsedWeekAndAcceptsTheNextExplicitJump() throws Exception {
        List<Integer> positions = new ArrayList<>();
        List<Boolean> animations = new ArrayList<>();
        field("selected").setInt(layer, 15);
        field("revision").setInt(layer, 4);
        field("previousCount").setInt(layer, 20);
        field("previousToday").setInt(layer, 12);
        field("engine").set(layer, new WeekLayer.Engine() {
            public View view() { return front; }
            public void pages(java.util.Map<Integer,WeekScene> pages) {}
            public void position(int week,int count,int today,boolean smooth) {
                positions.add(week);
                animations.add(smooth);
            }
        });
        Method apply = WeekLayer.class.getDeclaredMethod("apply", JSONObject.class);
        apply.setAccessible(true);
        JSONObject model = new JSONObject().put("visible", true).put("cssWidth", 400)
                .put("left",0).put("top",0).put("width",400).put("height",600)
                .put("count",20).put("today",13).put("week",12).put("smooth",true).put("revision",4);
        apply.invoke(layer,model);
        apply.invoke(layer,model.put("revision",5).put("week",13));
        assertEquals(Arrays.asList(15,13),positions);
        assertEquals(Arrays.asList(false,true),animations);
    }
    private void touch(int action, float x) throws Exception {
        MotionEvent event = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), action, origin[0] + x, origin[1] + 50, 0);
        try { assertTrue((boolean)dispatch.invoke(layer, event)); } finally { event.recycle(); }
    }
    private void hold() throws Exception {
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(451, TimeUnit.MILLISECONDS);
        MotionEvent held = (MotionEvent)field("holdDown").get(layer);
        FrameLayout box = (FrameLayout)field("box").get(layer);
        int[] location = new int[2];
        box.getLocationOnScreen(location);
        assertNotNull("held=" + held + " box=" + Arrays.toString(location) + " size=" + box.getWidth() + "x" + box.getHeight()
            + " shown=" + box.isShown() + " owner=" + field("owner").get(layer) + " calls=" + front.calls, front.answer);
    }
    @Test public void firstSwipeIsAcceptedAsSoonAsTheSplashReceivesInputReady() throws Exception {
        field("engine").set(layer, new WeekLayer.Engine() {
            public View view() { return front; }
            public void pages(java.util.Map<Integer,WeekScene> pages) {}
            public void position(int week,int count,int today,boolean smooth) {}
        });
        Method apply = WeekLayer.class.getDeclaredMethod("apply", JSONObject.class);
        apply.setAccessible(true);
        JSONObject state = new JSONObject().put("visible",true).put("interactive",false)
                .put("left",0).put("top",0).put("pixelScale",1).put("cssWidth",400).put("width",400).put("height",600);
        apply.invoke(layer,state);
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(32,TimeUnit.MILLISECONDS);
        assertTrue(front.calls.toString(),front.calls.stream().anyMatch(call -> call.contains("displayed(false)")));
        MotionEvent down = MotionEvent.obtain(downTime,downTime,MotionEvent.ACTION_DOWN,origin[0]+60,origin[1]+50,0);
        try { assertFalse((boolean)dispatch.invoke(layer,down)); } finally { down.recycle(); }

        apply.invoke(layer,new JSONObject(state.toString()).put("interactive",true));
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(32,TimeUnit.MILLISECONDS);
        assertTrue(front.calls.toString(),front.calls.stream().anyMatch(call -> call.contains("displayed(true)")));
        FrameLayout pager = (FrameLayout)field("box").get(layer);
        assertTrue(pager.getWidth()+"x"+pager.getHeight(),pager.getWidth()>140 && pager.getHeight()>50);
        pager.getLocationOnScreen(origin);
        touch(MotionEvent.ACTION_DOWN,60);
        touch(MotionEvent.ACTION_MOVE,130);
        touch(MotionEvent.ACTION_UP,140);
        assertEquals(Arrays.asList(0,2,1),actions);
    }
    private JSONObject cardBlock(String title, String... lines) throws Exception {
        org.json.JSONArray rows = new org.json.JSONArray();
        int detailHeight = 0;
        for (String line : lines) {
            boolean isPlace = line.endsWith("107");
            boolean isKind = line.equals("会议");
            int rowHeight = isPlace || isKind ? 10 : line.equals("–") ? 6 : 9;
            rows.put(new JSONObject().put("text", line).put("kind", isPlace ? "place" : isKind ? "extra" : "clock").put("height", rowHeight));
            detailHeight += rowHeight;
        }
        return new JSONObject().put("title", title).put("titleLines", 1).put("rows", rows).put("detailHeight", detailHeight);
    }

    private JSONObject cardContent(float blockHeight, String label, JSONObject... blocks) throws Exception {
        return new JSONObject().put("blockHeight", blockHeight).put("label", label).put("inset", 2)
                .put("titleSize", 9).put("titlePitch", 12).put("blocks", new org.json.JSONArray(Arrays.asList(blocks)));
    }

    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    @Test public void customTimeCardKeepsItsOwnBoundsAndHitTarget() throws Exception {
        org.json.JSONArray days = new org.json.JSONArray();
        for (int day = 0; day < 7; day++) {
            days.put(new JSONObject().put("iso", "2026-11-" + (23 + day)).put("date", 23 + day).put("label", "一"));
        }
        org.json.JSONArray frames = new org.json.JSONArray();
        frames.put(cardContent(108, "矩阵分析", cardBlock("矩阵分析")).put("day", 1).put("action", 20)
                .put("start", 1).put("end", 2).put("lane", 0).put("lanes", 2));
        frames.put(cardContent(32, "会议 08:45–09:15", cardBlock("会议", "08:45")).put("day", 1).put("action", 21)
                .put("start", 0).put("end", 0).put("lane", 1).put("lanes", 2).put("top", 18).put("height", 38).put("kindAccent", true));
        frames.put(cardContent(94, "党课", cardBlock("党课", "09:00", "–", "11:00", "教一107", "会议").put("footerStart", 3)).put("day", 2)
                .put("action", 22).put("start", 0).put("end", 0).put("top", 70).put("height", 100));
        String longTitle = "人工智能原理：模型与算法及其应用";
        String secondTitle = "矩阵分析";
        frames.put(cardContent(23.5f, longTitle + "、" + secondTitle,
                        cardBlock(longTitle, "107"), cardBlock(secondTitle, "09:20"))
                .put("day", 3).put("action", 23).put("start", 1).put("end", 1).put("conflictCount", 2));
        WeekScene scene = new WeekScene(new JSONObject().put("width", 390).put("scale", 1).put("grid", true)
                .put("gap", 0).put("month", 11).put("days", days).put("periods", new org.json.JSONArray())
                .put("gridHeight", 914).put("gridLateTime", "23:00").put("cards", frames));
        WeekScene.Button regular = scene.buttons.stream().filter(b -> b.id == 20).findFirst().get();
        WeekScene.Button meeting = scene.buttons.stream().filter(b -> b.id == 21).findFirst().get();
        assertEquals(1f, regular.y, 0.01f);
        assertEquals(118f, regular.h, 0.01f);
        assertEquals(18f, meeting.y, 0.01f);
        assertEquals(38f, meeting.h, 0.01f);
        assertTrue(regular.x + regular.w < meeting.x);
        assertTrue(meeting.label.contains("08:45–09:15"));
        Bitmap grid = Bitmap.createBitmap(390, (int) scene.bodyHeight, Bitmap.Config.ARGB_8888);
        scene.draw(new Canvas(grid), true, 390);
        int center = Math.round(meeting.x + meeting.w / 2);
        int left = (int) Math.floor(meeting.x) + 1;
        int right = (int) Math.ceil(meeting.x + meeting.w) - 2;
        int top = Math.round(meeting.y);
        assertEquals(0xff426c96, grid.getPixel(center, top + 1));
        assertNotEquals(0xff426c96, grid.getPixel(left, top + 5));
        assertNotEquals(0xff426c96, grid.getPixel(right, top + 5));
        assertTrue(scene.labels.stream().anyMatch(label -> label.text.equals("23:00")));
        WeekScene.Label lunch = scene.labels.stream().filter(label -> label.text.startsWith("午间")).findFirst().get();
        assertEquals(382f, lunch.x + lunch.w, 0.01f);
        WeekScene.Label evening = scene.labels.stream().filter(label -> label.text.startsWith("傍晚")).findFirst().get();
        assertEquals(382f, evening.x + evening.w, 0.01f);
        for (WeekScene.Label label : Arrays.asList(lunch, evening)) {
            int y = Math.round(label.y + label.h / 2);
            int x = Math.round(label.x);
            // Both dividers end 11 units before the text, with no leading dot.
            assertEquals(grid.getPixel(60, y), grid.getPixel(x - 15, y));
            assertEquals(grid.getPixel(60, y - 5), grid.getPixel(x - 9, y));
        }
        WeekScene.Label from = scene.labels.stream().filter(label -> label.text.equals("09:00")).findFirst().get();
        WeekScene.Label dash = scene.labels.stream().filter(label -> label.text.equals("–")).findFirst().get();
        WeekScene.Label until = scene.labels.stream().filter(label -> label.text.equals("11:00")).findFirst().get();
        assertEquals(9f, dash.y - from.y, 0.01f);
        assertEquals(6f, until.y - dash.y, 0.01f);
        WeekScene.Label activityRoom = scene.labels.stream().filter(label -> label.text.equals("教一107")).findFirst().get();
        WeekScene.Label activityKind = scene.labels.stream().filter(label -> label.text.equals("会议") && label.y > activityRoom.y).findFirst().get();
        assertEquals(147f, activityRoom.y, 0.01f);
        assertEquals(167f, activityKind.y + activityKind.h, 0.01f);
        WeekScene.Label first = scene.labels.stream().filter(label -> label.text.equals(longTitle)).findFirst().get();
        WeekScene.Label second = scene.labels.stream()
                .filter(label -> label.text.equals(secondTitle) && label.x > 100).findFirst().get();
        assertEquals(1, first.lines);
        WeekScene.Button conflict = scene.buttons.stream().filter(button -> button.id == 23).findFirst().get();
        assertEquals(1f, conflict.y, 0.01f);
        assertEquals(58f, conflict.h, 0.01f);
        assertTrue(first.y >= conflict.y && first.y + first.h < second.y);
        assertTrue(second.y + second.h <= conflict.y + conflict.h);
        WeekScene.Label room = scene.labels.stream().filter(label -> label.text.equals("107")).findFirst().get();
        assertTrue(first.y < room.y && room.y + room.h < second.y);
        assertTrue(conflict.label.contains(secondTitle));
    }

    @Test public void slowDragOutsideAnEditableCellStaysNative() throws Exception {
        touch(MotionEvent.ACTION_DOWN, 60);
        hold();
        front.answer.onReceiveValue("false");
        touch(MotionEvent.ACTION_MOVE, 130);
        touch(MotionEvent.ACTION_UP, 140);
        assertEquals(Arrays.asList(0, 2, 1), actions);
    }
    @Test public void secondPointerInvalidatesOnlyTheEditProbe() throws Exception {
        touch(MotionEvent.ACTION_DOWN, 60);
        hold();
        MotionEvent.PointerProperties[] ids = new MotionEvent.PointerProperties[2];
        MotionEvent.PointerCoords[] points = new MotionEvent.PointerCoords[2];
        for (int i = 0; i < 2; i++) {
            ids[i] = new MotionEvent.PointerProperties();
            ids[i].id = i;
            points[i] = new MotionEvent.PointerCoords();
            points[i].x = origin[0] + 60 + 30*i;
            points[i].y = origin[1] + 50;
        }
        for (int action : new int[]{261,262}) {
            MotionEvent e = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), action, 2, ids, points, 0, 0, 1, 1, 0, 0, 0, 0);
            try { assertTrue((boolean)dispatch.invoke(layer, e)); } finally { e.recycle(); }
            if (action == 261) front.answer.onReceiveValue("true");
        }
        touch(MotionEvent.ACTION_UP, 60);
        assertEquals(Arrays.asList(0,261,262,1), actions);
        assertTrue(front.calls.isEmpty());
    }
    @Test public void confirmedEditCancelsPagerOnceAndReceivesRelease() throws Exception {
        touch(MotionEvent.ACTION_DOWN, 60);
        hold();
        front.answer.onReceiveValue("true");
        touch(MotionEvent.ACTION_MOVE, 63);
        touch(MotionEvent.ACTION_UP, 63);
        assertEquals(Arrays.asList(0,3), actions);
        assertEquals(3, front.calls.size());
        assertTrue(front.calls.get(0).contains(".beginEdit("));
        assertTrue(front.calls.get(1).contains(".moveEdit("));
        assertTrue(front.calls.get(2).contains(".endEdit("));
    }
    @Test public void lateConfirmationAfterDragCannotStealTheGesture() throws Exception {
        touch(MotionEvent.ACTION_DOWN, 60);
        hold();
        touch(MotionEvent.ACTION_MOVE, 130);
        front.answer.onReceiveValue("true");
        touch(MotionEvent.ACTION_UP, 140);
        assertEquals(Arrays.asList(0, 2, 1), actions);
        assertTrue(front.calls.isEmpty());
    }
}
