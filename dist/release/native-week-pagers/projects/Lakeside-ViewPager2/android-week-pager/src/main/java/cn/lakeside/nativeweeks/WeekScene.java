package cn.lakeside.nativeweeks;

import android.graphics.*;
import android.os.Build;
import android.text.*;
import java.util.*;
import org.json.*;

/** Immutable native layout of one calendar week. Input consists of course records and viewport metrics. */
public final class WeekScene {
    public final boolean grid,quiet;
    public final float width, headingHeight, bodyHeight;
    private final float scale;
    private final Picture heading = new Picture(), body = new Picture();
    public final List<Button> buttons = new ArrayList<>();
    public final List<Label> labels = new ArrayList<>();
    private final JSONObject data;
    private Canvas canvas;
    private boolean rows;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private static final int WHITE=0xffffffff, INK=0xff203047, BLUE=0xff527da8, BG=0xfff6f8fc;
    public static class Frame {
        public final float x,y,w,h;
        Frame(float x,float y,float w,float h){this.x=x;this.y=y;this.w=Math.max(0,w);this.h=Math.max(0,h);}
    }
    public static final class Button extends Frame {
        public final boolean body; public final int id; public final String label;
        Button(boolean body,int id,String label,float x,float y,float w,float h){
            super(x,y,w,h);this.body=body;this.id=id;this.label=label;
        }
    }
    public static final class Label extends Frame {
        public final boolean body,left; public final String text; public final int color,weight,lines;
        public final float size,leading;
        public float tracking;
        Label(boolean body,String text,float x,float y,float w,float h,float size,float leading,int weight,int color,int lines,boolean left){
            super(x,y,w,h);this.body=body;this.text=text;this.size=size;this.leading=leading;this.weight=weight;this.color=color;this.lines=lines;this.left=left;
        }
    }
    public float scaleFor(float physicalWidth){return Math.abs(width*scale-physicalWidth)<=1?scale:physicalWidth/width;}
    private static int tint(int color,float alpha){return (color&0xffffff)|(Math.round(alpha*255)<<24);}
    public static Typeface font(int weight){
        return Build.VERSION.SDK_INT>=28 ? Typeface.create(Typeface.DEFAULT,weight,false) :
            Typeface.create(weight>=600?"sans-serif-medium":"sans-serif",Typeface.NORMAL);
    }
    private final TextPaint measure = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private float textWidth(String text,float size,int weight){
        measure.setTypeface(font(weight));measure.setTextSize(size*scale);return measure.measureText(text)/scale;
    }
    private int lineCount(String text,float w,float size,int weight,int max){
        measure.setTypeface(font(weight));measure.setTextSize(size*scale);
        return StaticLayout.Builder.obtain(text,0,text.length(),measure,Math.max(1,Math.round(w*scale)))
            .setIncludePad(false).setMaxLines(max).setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED).build().getLineCount();
    }
    // Balance short CJK card titles in the available column. Both text stacks
    // then wrap and ellipsize the original string with their native paragraph API.
    private float balancedWidth(String title,float width,float size,int lines,int limit){
        if(lines<2 || lineCount(title,width,size,600,limit+1)>limit)return width;
        int low=1,high=Math.round(width*scale);
        while(low<high){
            int mid=(low+high)/2;
            if(lineCount(title,mid/scale,size,600,limit+1)<=lines)high=mid;
            else low=mid+1;
        }
        return Math.min(width,(low+1)/scale);
    }
    private static JSONObject item(JSONArray a,int i) throws JSONException {return a.getJSONObject(i);}
    private void text(String value,float x,float y,float w,float h,float size,float leading,int weight,int color,int lines,boolean left){
        if(!value.isEmpty() && w>0 && h>0)labels.add(new Label(rows,value,x,y,w,h,size,leading,weight,color,lines,left));
    }
    private void center(String value,float x,float y,float w,float h,float size,int weight,int color){
        text(value,x,y,w,h,size,h,weight,color,1,false);
    }
    private void button(int id,String label,float x,float y,float w,float h){buttons.add(new Button(rows,id,label,x,y,w,h));}
    private void box(float x,float y,float w,float h,float radius,int color){
        paint.setColor(color);canvas.drawRoundRect(x,y,x+w,y+h,radius,radius,paint);
    }
    private void outline(float x,float y,float w,float h,float r,int color,boolean dashed){
        paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1);if(dashed)paint.setPathEffect(new DashPathEffect(new float[]{3,2},0));
        box(x+.5f,y+.5f,w-1,h-1,r,color);paint.setStyle(Paint.Style.FILL);paint.setPathEffect(null);
    }
    private static int foreground(String color){
        switch(color){case "purple":return 0xff7a659b;case "teal":return 0xff4f7c6d;case "apricot":return 0xffa1814e;default:return 0xff426c96;}
    }
    private static int background(String color){
        switch(color){case "purple":return 0xffeee9f6;case "teal":return 0xffe5f1ec;case "apricot":return 0xfffaf0df;default:return 0xffe5eef8;}
    }
    public WeekScene(JSONObject data) throws JSONException {
        this.data=data;width=(float)data.getDouble("width");scale=(float)data.getDouble("scale");
        grid=data.getBoolean("grid");quiet=data.optBoolean("quiet");
        float gap=(float)data.optDouble("gap");
        headingHeight=grid?gap+65:0;
        canvas=heading.beginRecording((int)Math.ceil(width),Math.max(1,(int)Math.ceil(headingHeight)));
        if(grid)heading(gap);
        heading.endRecording();rows=true;
        // Pictures retain vector commands; content may extend past the viewport.
        canvas=body.beginRecording((int)Math.ceil(width),Integer.MAX_VALUE/64);
        boolean empty=data.getJSONArray("cards").length()==0;
        float end=grid?grid(empty):list(empty);
        center(data.optBoolean("demo")?"示例课程与作息 · 不代表真实教学安排":"教务导入课表 · 已保存到此设备",0,end+22,width,14,9,400,0xffa3b0bd);
        lake(width/2f-11.5f,end+43,23);
        bodyHeight=end+66+104;
        body.endRecording();canvas=null;
    }
    private void lake(float x,float y,float size){
        canvas.save();canvas.translate(x,y);canvas.scale(size/24,size/24);
        paint.setColor(0xff8ca9bf);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1.8f);paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeJoin(Paint.Join.ROUND);
        Path path=new Path();path.moveTo(3,10);path.lineTo(8,5);path.lineTo(13,10);path.lineTo(16,7);path.lineTo(21,12);
        path.moveTo(3,15);path.cubicTo(6,12,9,18,12,15);path.cubicTo(15,12,18,18,21,15);
        path.moveTo(5,19);path.cubicTo(8,17,10,21,13,19);path.cubicTo(16,17,17,21,19,19);
        canvas.drawPath(path,paint);canvas.restore();paint.setStyle(Paint.Style.FILL);
    }
    private void heading(float gap) throws JSONException {
        box(0,0,width,gap,0,BG);box(0,headingHeight-1,width,1,0,0xffedf1f5);
        center(data.getInt("month")+"月",0,gap+9,38,47,9,400,0xff94a0b0);
        JSONArray days=data.getJSONArray("days");float col=(width-46)/7;
        for(int i=0;i<days.length();i++){
            JSONObject day=item(days,i);float x=38+i*col;
            center(day.getString("label"),x,gap+9,col,14,10,400,0xff8290a3);
            String iso=day.getString("iso");boolean today=iso.equals(data.optString("today")), focus=iso.equals(data.optString("focus"));
            float badge=x+(col-28)/2, top=gap+28;
            if(today||focus)box(badge,top,28,28,10,today?BLUE:0xffeef4fa);
            if(focus&&!today)outline(badge,top,28,28,10,0xffb8ccdf,false);
            center(day.getString("date"),x,top+.25f,col,28,14,500,today?WHITE:focus?BLUE:i>=5?0xff9eabb9:INK);
            button(i,"查看 "+iso+" 的课程",x,gap+9,col,47);
        }
    }
    private static float row(int s){return (s-1)*60+(s>4?32:0)+(s>9?32:0);}
    private float grid(boolean empty) throws JSONException {
        float emptyHeight=empty?empty(true):0, col=(width-46)/7;
        float leading=(float)data.optDouble("gridLeading",0);
        float body=(float)data.optDouble("gridHeight",844);
        float offset=emptyHeight+leading;
        if(leading>0)center(data.optString("gridEarlyTime"),0,emptyHeight,38,9,8,400,0xff8392a4);
        if(body>leading+844)center(data.optString("gridLateTime"),0,emptyHeight+body-9,38,9,8,400,0xff8392a4);
        for(int[] segment:new int[][]{{1,4},{5,5},{10,4}}){
            float y=offset+row(segment[0]),h=segment[1]*60;
            box(38+5*col,y,2*col,h,0,0xfffafbfd);
            for(int i=0;i<7;i++)box(38+i*col,y,1,h,0,0xfff1f4f7);
            for(int i=1;i<=segment[1];i++)box(38,y+i*60-1,col*7,1,0,0xfff0f3f7);
        }
        JSONArray periods=data.getJSONArray("periods");
        for(int i=0;i<periods.length();i++){
            JSONObject period=item(periods,i);int section=period.getInt("section");float y=offset+row(section)+13f;
            center(section<10?"0"+section:""+section,0,y,38,13,11,500,0xff8392a4);
            center(period.optString("start"),0,y+14,38,9,8,400,0xffacb6c2);
            center(period.optString("end"),0,y+24,38,9,8,400,0xffacb6c2);
        }
        divider(offset+240,"午间 · 慢下来，好好吃饭",false);
        divider(offset+572,"傍晚 · 留住一刻湖光",true);
        JSONArray cards=data.getJSONArray("cards");
        for(int i=0;i<cards.length();i++)card(item(cards,i),emptyHeight,col);
        return emptyHeight+body;
    }
    private void divider(float y, String title, boolean showDot) {
        float textWidth = textWidth(title, 8, 400) + title.length() * .5f;
        float textX = width - 8 - textWidth;
        float dotX = textX - 10;
        float lineEnd = (showDot ? dotX : textX) - 11;
        box(46, y + 15.5f, Math.max(0, lineEnd - 46), 1, 0, 0xfff0f3f7);
        if (showDot) box(dotX, y + 14.5f, 3, 3, 2, 0xffbdcbd7);
        text(title, textX, y, textWidth, 32, 8, 32, 400, 0xffa5b0bd, 1, true);
        labels.get(labels.size() - 1).tracking = .5f;
    }
    private void card(JSONObject card, float offset, float col) throws JSONException {
        int first = card.getInt("start"), last = card.getInt("end"), conflict = card.optInt("conflictCount");
        int lane = card.optInt("lane"), lanes = card.optInt("lanes", 1);
        float side = lanes > 1 ? 1 : .4f;
        float laneWidth = col / lanes;
        float x = 38 + (card.getInt("day") - 1) * col + lane * laneWidth + side;
        float y = offset + (float) card.optDouble("top", row(first) + 1);
        float w = laneWidth - 2 * side;
        float h = (float) card.optDouble("height", row(last) + 60 - row(first) - 2);
        float pad = lanes > 1 ? 2 : 3, left = x + pad, inner = Math.max(1, w - pad * 2);
        int fg = foreground(card.optString("color"));
        float radius = Math.min(7, Math.min(w, h) / 2);
        box(x, y, w, h, radius, background(card.optString("color")));
        outline(x, y, w, h, radius, conflict > 0 ? 0xffb18466 : 0x66ffffff, conflict > 0);
        boolean kind = card.optBoolean("kindAccent");
        if (kind && radius > 0) paintActivityAccent(x, y, w, h, radius, fg);
        if (card.optBoolean("degree")) box(x + 1, y + 4, 2, Math.max(0, Math.min(14, h - 5)), 2, tint(fg, .42f));

        JSONArray blocks = card.getJSONArray("blocks");
        boolean split = blocks.length() > 1;
        String badge = card.optString("badge");
        float blockHeight = (float) card.getDouble("blockHeight");
        float top = y + (float) card.getDouble("inset") + (kind ? 2 : 1);
        float size = (float) card.getDouble("titleSize"), pitch = (float) card.getDouble("titlePitch");
        paintCardBlock(item(blocks, 0), left, top, inner, blockHeight, size, pitch, fg, split);
        top += blockHeight;
        if (!badge.isEmpty()) {
            box(left, top, inner, 10, 2, 0xb0ffffff);
            center(badge, left, top, inner, 10, 8, 400, 0xff986448);
            top += 10;
        } else if (split) {
            box(left, top, inner, 1, 0, tint(fg, .24f));
            top++;
        }
        if (split) paintCardBlock(item(blocks, 1), left, top, inner, blockHeight, size, pitch, fg, true);
        button(card.getInt("action"), card.getString("label"), x, y, w, h);
    }

    private void paintActivityAccent(float x, float y, float w, float h, float radius, int color) {
        float stroke = Math.min(2, radius);
        float inset = stroke / 2;
        canvas.save();
        canvas.clipRect(x, y, x + w, y + Math.min(radius, 3f));
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(stroke);
        box(x + inset, y + inset, w - stroke, h - stroke, radius - inset, color);
        paint.setStyle(Paint.Style.FILL);
        canvas.restore();
    }

    private void paintCardBlock(JSONObject block, float x, float y, float width, float height,
                                float size, float pitch, int color, boolean centered) throws JSONException {
        String title = block.getString("title");
        int limit = block.getInt("titleLines");
        int lines = limit == 0 ? 0 : Math.min(limit, lineCount(title, width, size, 600, limit));
        JSONArray details = block.getJSONArray("rows");
        float detailHeight = (float) block.optDouble("detailHeight", details.length() * 10);
        int footerStart = block.optInt("footerStart", details.length());
        boolean hasFooter = footerStart < details.length();
        float top = centered && !hasFooter ? y + (height - lines * pitch - detailHeight) / 2 : y;
        if (lines > 0) {
            float nameWidth = balancedWidth(title, width, size, lines, limit);
            text(title, x + (width - nameWidth) / 2, top, nameWidth, lines * pitch, size, pitch, 600, color, limit, false);
            top += lines * pitch;
        }
        for (int i = 0; i < details.length(); i++) {
            if (i == footerStart) {
                // Footer rows are location and activity type, each 10 units high.
                top = Math.max(top, y + height - (details.length() - footerStart) * 10);
            }
            JSONObject row = item(details, i);
            String value = row.getString("text"), kind = row.getString("kind");
            int weight = kind.equals("place") ? 550 : 400;
            float rowHeight = (float) row.optDouble("height", 10);
            if (textWidth(value, 8, weight) <= width) {
                center(value, x, top, width, rowHeight, 8, weight, kind.equals("extra") ? tint(color, .72f) : color);
            }
            top += rowHeight;
        }
    }

    private float empty(boolean grid){
        boolean no=data.optBoolean("noMeetings");float y=grid?12:45;
        if(!grid){lake(width/2-24,y+22,48);y+=133;}
        center(no?"课表里还没有课程":"这一周，暂时没有课",12,y,width-24,27,19,600,INK);y+=grid?31:39;
        center(no?"从教务导入学期课程。":"试试切换教学周，或查看已有课程的上课周次。",10,y,width-20,22,12,400,0xff8b9aaa);y+=grid?26:47;
        String action=no?"从教务导入":"回到本周";if(no)box(width/2-54,y,108,48,12,BLUE);
        center(action+"  →",width/2-58,y,116,48,13,500,no?WHITE:BLUE);button(-1,action,width/2-64,y,128,48);y+=48;
        if(data.optBoolean("demoButton")){y+=10;center("先看看示例课表",0,y,width,44,12,400,0xff718096);button(-2,"先看看示例课表",24,y,width-48,44);y+=44;}
        return grid?y+12:Math.max(410,y+45);
    }
    private float list(boolean empty) throws JSONException {
        box(0,0,width,100000,0,BG);if(empty)return empty(false);
        float margin=width<=374?12:16,w=width-margin*2,y=12;
        JSONArray list=data.getJSONArray("list"),days=data.getJSONArray("days");
        for(int i=0;i<list.length();i++){
            JSONObject section=item(list,i);int index=section.getInt("day")-1;JSONObject day=item(days,index);
            String iso=day.getString("iso"),name="周"+day.getString("label");float x=margin+2;
            text(name,x,y,28,32,13,32,600,BLUE,1,true);x+=34;
            boolean focused=iso.equals(data.optString("focus"));
            text(iso.substring(5),x,y,34,32,11,32,focused?600:400,focused?BLUE:0xff8997a8,1,true);x+=39;
            if(iso.equals(data.optString("today"))){box(x,y+8,29,16,5,0xffe7eff7);center("今天",x,y+8,29,16,9,400,BLUE);x+=36;}
            box(x,y+16,width-margin-50-x,1,0,0xffe5ebf1);center(section.getInt("groups")+" 个时段",width-margin-44,y,44,32,9,400,0xffa0adba);
            button(index,name+" "+iso,margin,y,w,32);y+=36;
            JSONArray items=section.getJSONArray("items");
            for(int j=0;j<items.length();j++){
                JSONObject c=item(items,j);if(j>0)y+=c.optBoolean("grouped")?7:9;
                float pad=width<=374?13:16,inner=w-2*pad, fs=width<=374?16:17, leading=fs*1.42f;
                String title=c.getString("title");boolean conflict=c.optBoolean("conflict");
                float nameWidth=inner-(conflict?56:0), nameHeight=leading*lineCount(title,nameWidth,fs,600,50);
                String sections=c.getString("sections");
                String meta=sections.isEmpty()?c.getString("place"):sections+"  ·  "+c.getString("place");
                float metaHeight=17*lineCount(meta,inner,11,400,50),h=Math.max(88,14+nameHeight+5+21+4+metaHeight+13);
                int fg=foreground(c.getString("color"));box(margin,y,w,h,13,background(c.getString("color")));outline(margin,y,w,h,13,conflict?0xffb18466:0xaaffffff,conflict);
                text(title,margin+pad,y+14,nameWidth,nameHeight,fs,leading,600,fg,50,true);
                if(conflict){box(width-margin-pad-48,y+14,48,17,6,0xb8ffffff);center("时段冲突",width-margin-pad-48,y+14,48,17,9,400,0xff986448);}
                text(c.getString("time"),margin+pad,y+19+nameHeight,inner,21,14,21,500,tint(fg,.88f),1,true);
                text(meta,margin+pad,y+44+nameHeight,inner,metaHeight,11,17,400,tint(fg,.76f),50,true);
                button(c.getInt("action"),c.getString("label"),margin,y,w,h);y+=h;
            }
            y+=i==list.length()-1?6:15;
        }
        return y;
    }
    public void draw(Canvas c,boolean isBody,float physicalWidth){
        c.save();float s=scaleFor(physicalWidth);c.scale(s,s);c.drawPicture(isBody?body:heading);c.restore();
    }
}
