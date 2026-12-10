package cn.lakeside.nativeweeks;

import android.content.Context;
import android.graphics.Canvas;
import android.view.View;
import android.widget.*;


public final class CourseWeekLayout extends LinearLayout {
    private final Section heading,rows;
    private final ScrollView scroll;
    private final WeekLayer.Events events;
    private WeekScene scene;
    private int week;
    public CourseWeekLayout(Context c,WeekLayer.Events e){
        super(c);events=e;setOrientation(VERTICAL);setBackgroundColor(-1);
        heading=new Section(false);rows=new Section(true);scroll=new ScrollView(c);scroll.setVerticalScrollBarEnabled(false);scroll.setFillViewport(false);
        scroll.setOverScrollMode(OVER_SCROLL_NEVER);scroll.setNestedScrollingEnabled(true);
        addView(heading,new LayoutParams(-1,0));addView(scroll,new LayoutParams(-1,0,1));scroll.addView(rows,new ScrollView.LayoutParams(-1,-2));
        scroll.setOnScrollChangeListener((v,x,y,ox,oy)->{if(scene!=null&&getWidth()>0)events.scrolled(week,y/scene.scaleFor(getWidth()));});
    }
    public void bind(int w,WeekScene value){
        if(w==week&&scene==value)return;
        week=w;scene=value;heading.populate();rows.populate();requestLayout();
    }
    public void bindPage(int w,WeekScene value){
        bind(w,value);
        // A recycled holder can already be at zero while this week's glass
        // backdrop still has its old offset. scrollTo won't notify in that case.
        if(scroll.getScrollY()==0 || value==null || getWidth()==0)events.scrolled(w,0);
        scroll.scrollTo(0,0);
    }
    public int week(){return week;}
    @Override protected void onMeasure(int widthSpec,int heightSpec){
        float scale=scene==null?0:scene.scaleFor(MeasureSpec.getSize(widthSpec));
        heading.getLayoutParams().height=scene==null?0:Math.round(scene.headingHeight*scale);
        super.onMeasure(widthSpec,heightSpec);
    }
    // Fallback fonts can have taller metrics than the primary Latin font. Match
    // the measured native baseline interval to the timetable's line spacing.
    private static final class WeekText extends TextView {
        int pitch;
        WeekText(Context context){super(context);}
        @Override protected void onMeasure(int w,int h){
            super.onMeasure(w,h);
            android.text.Layout layout=getLayout();
            if(getMaxLines()==1 || layout==null || layout.getLineCount()<2)return;
            int difference=pitch-(layout.getLineBaseline(1)-layout.getLineBaseline(0));
            if(difference!=0){setLineSpacing(getLineSpacingExtra()+difference,1);super.onMeasure(w,h);}
        }
    }
    private final class Section extends FrameLayout{
        final boolean body;
        Section(boolean b){super(CourseWeekLayout.this.getContext());body=b;setWillNotDraw(false);}
        void populate(){
            removeAllViews();
            if(scene==null)return;
            for(WeekScene.Label label:scene.labels)if(label.body==body){
                WeekText text=new WeekText(getContext());text.setTag(label);text.setText(label.text);
                text.setIncludeFontPadding(false);text.setMaxLines(label.lines);text.setEllipsize(android.text.TextUtils.TruncateAt.END);
                text.setLetterSpacing(label.tracking/label.size);text.setTypeface(WeekScene.font(label.weight));text.setTextColor(label.color);
                text.setGravity(android.view.Gravity.CENTER_VERTICAL|(label.left?android.view.Gravity.LEFT:android.view.Gravity.CENTER_HORIZONTAL));
                text.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_BALANCED);
                text.setHyphenationFrequency(android.text.Layout.HYPHENATION_FREQUENCY_NONE);
                addView(text);
            }
            for(WeekScene.Button btn:scene.buttons)if(btn.body==body){
                View v=new View(getContext());v.setTag(btn);v.setContentDescription(btn.label);v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
                v.setOnClickListener(view->events.action(week,btn.id));addView(v);
            }
            invalidate();
        }
        @Override protected void onMeasure(int w,int h){
            int width=MeasureSpec.getSize(w);float s=scene==null?0:scene.scaleFor(width);
            for(int i=0;i<getChildCount();i++){
                View v=getChildAt(i);WeekScene.Frame b=(WeekScene.Frame)v.getTag();
                if(v instanceof TextView){
                    TextView text=(TextView)v;WeekScene.Label label=(WeekScene.Label)b;
                    if(text.getTextSize()!=label.size*s){
                        text.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,label.size*s);
                    }
                    ((WeekText)text).pitch=Math.round(label.leading*s);

                }
                FrameLayout.LayoutParams lp=(FrameLayout.LayoutParams)v.getLayoutParams();
                lp.leftMargin=Math.round(b.x*s);lp.topMargin=Math.round(b.y*s);lp.width=Math.round(b.w*s);lp.height=Math.round(b.h*s);
            }
            super.onMeasure(w,MeasureSpec.makeMeasureSpec(scene==null?0:Math.round((body?scene.bodyHeight:scene.headingHeight)*s),MeasureSpec.EXACTLY));
        }
        @Override protected void onDraw(Canvas c){if(scene!=null){scene.draw(c,body,getWidth());if(body)events.drawn(week,scene);}}
    }
}
