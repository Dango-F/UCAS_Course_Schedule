package cn.lakeside.nativeweeks;

import android.content.Context;
import android.graphics.*;
import android.os.SystemClock;
import android.view.*;
import android.view.animation.PathInterpolator;
import android.widget.FrameLayout;
import java.util.ArrayList;

/** A grid/list change animates the two native surfaces. Horizontal paging always draws live. */
final class WeekModeTransition extends FrameLayout {
    private static final int CARD_MS = 120, FADE_MS = 70;
    private static final PathInterpolator SLIDE = new PathInterpolator(.23f,.55f,.28f,1f);
    private static final PathInterpolator FADE = new PathInterpolator(0f,0f,.58f,1f);
    private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final ArrayList<Rect> cards = new ArrayList<>();
    private Bitmap outgoing, incoming;
    private WeekScene expected;
    private int week, duration;
    private boolean nativeDrawn, opening;
    private long start;

    WeekModeTransition(Context c){super(c);}

    void begin(int w,WeekScene oldPage,WeekScene next,float listScroll,boolean animate){
        if(expected==next)return;
        stop();
        if(!animate || oldPage==null || oldPage.grid==next.grid || !isShown() || getChildCount()==0 || getWidth()<=0 || getHeight()<=0)return;
        // Snapshot only during an explicit layout toggle. Replaying native pixels avoids
        // rebuilding either text layout or moving Vue text on every animation frame.
        outgoing=snapshot();
        if(outgoing==null)return;
        week=w;expected=next;opening=!next.grid;
        WeekScene list=opening?next:oldPage;
        float scale=list.scaleFor(getWidth());
        for(WeekScene.Button b:list.buttons){
            if(!b.body || b.id<10)continue;
            int y=Math.round((b.y-listScroll)*scale),bottom=Math.round((b.y+b.h-listScroll)*scale);
            if(y<getHeight() && bottom>0)cards.add(new Rect(Math.round(b.x*scale),Math.max(0,y),
                Math.round((b.x+b.w)*scale),Math.min(getHeight(),bottom)));
        }
        duration=cards.isEmpty()?FADE_MS:CARD_MS+Math.min(26*(cards.size()-1),130);
        postDelayed(timeout,500);
        invalidate();
    }
    private final Runnable timeout=()->{if(incoming==null)stop();};
    void drawn(int w,WeekScene current){if(w==week && current==expected)nativeDrawn=true;}
    private Bitmap snapshot(){
        try {
            Bitmap bitmap=Bitmap.createBitmap(getWidth(),getHeight(),Bitmap.Config.ARGB_8888);
            getChildAt(0).draw(new Canvas(bitmap));
            return bitmap;
        } catch(IllegalArgumentException | IllegalStateException | OutOfMemoryError unavailable){return null;}
    }
    void stop(){
        if(outgoing==null && expected==null)return;
        removeCallbacks(timeout);expected=null;nativeDrawn=false;incoming=null;outgoing=null;cards.clear();
        invalidate();
    }
    @Override protected void dispatchDraw(Canvas canvas){
        if(outgoing==null){super.dispatchDraw(canvas);return;}
        if(incoming==null){
            super.dispatchDraw(canvas);
            if(nativeDrawn){incoming=snapshot();start=SystemClock.uptimeMillis();}
            if(incoming==null){
                paint.setAlpha(255);canvas.drawBitmap(outgoing,0,0,paint);postInvalidateOnAnimation();return;
            }
            removeCallbacks(timeout);
        }
        long elapsed=SystemClock.uptimeMillis()-start;
        if(elapsed>=duration){stop();super.dispatchDraw(canvas);return;}
        float t=opening?elapsed:duration-elapsed;
        Bitmap list=opening?incoming:outgoing, grid=opening?outgoing:incoming;
        paint.setAlpha(255);canvas.drawBitmap(grid,0,0,paint);
        int layer=canvas.saveLayerAlpha(0,0,getWidth(),getHeight(),Math.round(255*FADE.getInterpolation(Math.min(1,t/FADE_MS))));
        canvas.drawColor(0xfff6f8fc);
        canvas.save();
        for(Rect rect:cards)canvas.clipRect(rect,Region.Op.DIFFERENCE);
        canvas.drawBitmap(list,0,0,paint);canvas.restore();
        float spread=duration-CARD_MS;
        float displacement=Math.min(72*expected.scaleFor(getWidth()),getWidth()*.18f);
        for(int i=0;i<cards.size();i++){
            Rect rect=cards.get(i);
            float delay=cards.size()<2?0:spread*i/(cards.size()-1);
            float progress=SLIDE.getInterpolation(Math.max(0,Math.min(1,(t-delay)/CARD_MS)));
            canvas.save();canvas.translate(-displacement*(1-progress),0);
            paint.setAlpha(Math.round(255*progress));canvas.drawBitmap(list,rect,rect,paint);canvas.restore();
        }
        canvas.restoreToCount(layer);postInvalidateOnAnimation();
    }
    @Override protected void onDetachedFromWindow(){stop();super.onDetachedFromWindow();}
}
