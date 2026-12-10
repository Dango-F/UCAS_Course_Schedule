package cn.lakeside.nativeweeks;

import android.app.Activity;
import android.view.*;
import android.webkit.WebView;
import android.widget.FrameLayout;
import java.lang.reflect.*;
import java.util.*;
import org.json.*;

/** Hosts the Android pager immediately behind the timetable WebView. The
 * foreground WebView keeps the app controls and their original backdrop filters. */
public final class WeekLayer {
    public interface Engine {
        View view();
        void pages(Map<Integer,WeekScene> scenes);
        void position(int week, int count, int currentTeachingWeek, boolean smooth);
        default void setGlassEnabled(boolean enabled) {}
        default boolean ownsLayoutTransition(){return false;}
    }
    public interface Events {
        void action(int week,int id);
        void scrolled(int week,float top);
        void select(int week);
        void optics(double week);
        void motion(boolean moving);
        default void drawn(int week,WeekScene page) {}
    }
    private static WeekLayer active;
    private static String pendingToken;
    private final Activity activity;
    private final WebView front;
    private final ViewGroup parent;
    private final WeekModeTransition box;
    private final Map<Integer,Float> scrollPositions = new HashMap<>();
    private final String token;
    private JSONObject model = new JSONObject();
    private Window.Callback original,proxy;
    private Engine engine;
    private float downX, downY;
    private enum TouchOwner { WINDOW, PAGER, EDITOR, CONSUMED }
    private TouchOwner owner = TouchOwner.WINDOW;
    private MotionEvent holdDown;
    private int gesture;
    private final Runnable checkHold = this::checkGridHold;
    private final Map<Integer,String> source = new HashMap<>();
    private final Map<Integer,WeekScene> scenes = new HashMap<>();
    private final Map<View,android.graphics.drawable.Drawable> backgrounds = new HashMap<>();
    private int selected, revision=-1;
    private int previousCount, previousToday;
    private Integer requestedWeek;
    private boolean presented;
    private double opticalWeek = Double.NaN;

    private WeekLayer(Activity a,WebView w,String id){
        activity=a;front=w;token=id;
        // App-Vue puts its WebView in a pull-to-refresh LinearLayout. A second
        // measured child there steals height from the live timetable.
        View branch=w;
        while(branch.getParent() instanceof ViewGroup && (!(branch.getParent() instanceof FrameLayout)
                || branch.getParent().getClass().getName().contains("PullToRefresh"))){
            branch=(View)branch.getParent();
            if(branch.getBackground()!=null){backgrounds.put(branch,branch.getBackground());branch.setBackground(null);}

        }
        parent=(ViewGroup)branch.getParent();
        box=new WeekModeTransition(a);box.setClipChildren(true);
        parent.addView(box,parent.indexOfChild(branch),new FrameLayout.LayoutParams(1,1));
        front.setBackgroundColor(android.graphics.Color.TRANSPARENT);
    }
    private static void collect(View v,List<WebView> result){
        if(v instanceof WebView){result.add((WebView)v);return;}
        if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v; for(int i=0;i<g.getChildCount();i++)collect(g.getChildAt(i),result);}
    }
    public static void update(Activity a,String data){
        a.runOnUiThread(()->{
            try{
                JSONObject m=new JSONObject(data);String id=m.getString("token");
                if(m.optBoolean("dispose")){
                    if(active!=null && active.token.equals(id))active.destroy();
                    if(id.equals(pendingToken))pendingToken=null;
                    return;
                }
                if(active!=null && active.token.equals(id)){active.apply(m);return;}
                if(id.equals(pendingToken))return;
                pendingToken=id;
                List<WebView> views=new ArrayList<>();collect(a.getWindow().getDecorView(),views);
                for(WebView w:views){
                    String url=w.getUrl();
                    if(url==null || !(url.startsWith("file:") || url.equals("about:blank")))continue;
                    w.evaluateJavascript("location.protocol==='file:' && window.__nativeWeeks?.token==="+JSONObject.quote(id),value->{
                        if(!"true".equals(value)||!id.equals(pendingToken)||w.getParent()==null)return;
                        pendingToken=null;
                        if(active!=null)active.destroy();
                        active=new WeekLayer(a,w,id);active.apply(m);active.installTouch();
                        active.call("ready()");
                    });
                }
                a.getWindow().getDecorView().postDelayed(()->{if(id.equals(pendingToken))pendingToken=null;},400);
            }catch(JSONException ex){throw new IllegalArgumentException(ex);}
        });
    }
    private void call(String expr){
        front.evaluateJavascript("if(window.__nativeWeeks?.token==="+JSONObject.quote(token)+"){window.__nativeWeeks."+expr+"}",null);
    }
    private double pixelScale(JSONObject state){
        return state.optDouble("pixelScale",front.getWidth()/Math.max(1.0,state.optDouble("cssWidth",1)));
    }
    private void apply(JSONObject m){
        if (!m.optBoolean("visible") || m.optInt("revision") != revision) forgetHold();
        boolean hadGlass = model.optBoolean("glass", true);
        model=m;
        double scale=pixelScale(m);
        int[] wf=new int[2],pf=new int[2];front.getLocationOnScreen(wf);parent.getLocationOnScreen(pf);
        int left=(int)Math.round(m.optDouble("left")*scale), top=(int)Math.round(m.optDouble("top")*scale);
        box.setX(wf[0]-pf[0]+left);
        box.setY(wf[1]-pf[1]+top);
        ViewGroup.LayoutParams lp=box.getLayoutParams();
        int width=(int)Math.round((m.optDouble("left")+m.optDouble("width"))*scale)-left;
        int height=(int)Math.round((m.optDouble("top")+m.optDouble("height"))*scale)-top;
        if(lp.width!=width || lp.height!=height){lp.width=width;lp.height=height;box.setLayoutParams(lp);}
        box.setVisibility(m.optBoolean("visible")?View.VISIBLE:View.INVISIBLE);
        if(engine==null){
            selected=m.optInt("week");engine=PagerFactory.create(activity,m,new Events(){
                public void drawn(int week,WeekScene page){
                    box.drawn(week,page);
                    if(!presented && selected==week && model.optBoolean("visible")){
                        presented=true;
                        box.post(()->call("presented()"));
                    }
                }
                public void action(int w,int id){call("action("+w+","+id+")");}
                public void scrolled(int w,float top){scrollPositions.put(w,top);call("scrolled("+w+","+top+")");}
                public void select(int week){
                    selected=week;
                    if(requestedWeek==null || requestedWeek==week)call("selected("+week+","+revision+")");
                }
                public void optics(double week){
                    opticalWeek=week;
                    if(model.optBoolean("glass",true))call("optics("+week+")");
                }
                public void motion(boolean moving){
                    if (moving) forgetHold();
                    if (!moving && requestedWeek!=null) {
                        if (requestedWeek!=selected) return;
                        requestedWeek=null;
                    }
                    call("motion("+moving+","+selected+","+revision+")");
                }
            });
            box.addView(engine.view(),new FrameLayout.LayoutParams(-1,-1));
        }
        boolean glass = m.optBoolean("glass", true);
        engine.setGlassEnabled(glass);
        if(glass && !hadGlass && !Double.isNaN(opticalWeek))call("optics("+opticalWeek+")");
        JSONObject incoming=m.optJSONObject("pages");
        if(incoming!=null){
            WeekScene previousPage=scenes.get(selected);
            Set<Integer> retained=new HashSet<>();
            JSONArray keys=m.optJSONArray("available");
            if(keys!=null)for(int i=0;i<keys.length();i++)retained.add(keys.optInt(i));
            for(Iterator<String> it=incoming.keys();it.hasNext();){
                String key=it.next();int w=Integer.parseInt(key);retained.add(w);
                JSONObject data=incoming.optJSONObject(key);String serialized=data.toString();
                if(!serialized.equals(source.get(w))){
                    try { scenes.put(w,new WeekScene(data));source.put(w,serialized); }
                    catch(JSONException ex){throw new IllegalArgumentException("Invalid week data "+w,ex);}
                }
            }
            source.keySet().retainAll(retained);scenes.keySet().retainAll(retained);
            if(!engine.ownsLayoutTransition() && previousPage!=null && scenes.get(selected)!=null && previousPage.grid!=scenes.get(selected).grid)
                box.begin(selected,previousPage,scenes.get(selected),scenes.get(selected).grid && scrollPositions.containsKey(selected)?scrollPositions.get(selected):0f,
                    m.optBoolean("visible") && m.optBoolean("interactive") && !m.optBoolean("quiet"));
            scrollPositions.keySet().retainAll(retained);
            engine.pages(scenes);
        }
        if(m.optBoolean("positionReady",true) && (m.optInt("revision")!=revision || previousCount!=m.optInt("count") || previousToday!=m.optInt("today"))){
            boolean newCommand = m.optInt("revision") != revision;
            previousCount=m.optInt("count"); previousToday=m.optInt("today");
            revision=m.optInt("revision");
            JSONObject timing=m.optJSONObject("preparation");
            if(timing!=null && activity.getPackageName().endsWith("probe")){
                final String sample=timing+" nativeAt="+System.currentTimeMillis();
                // Local QA only. Some Honor builds suppress app logcat even with a tag override.
                new Thread(()->{
                    java.io.File dir=activity.getExternalFilesDir(null);
                    if(dir==null)return;
                    try(java.io.FileWriter writer=new java.io.FileWriter(new java.io.File(dir,"week-preparation.log"),true)){
                        writer.write(sample+"\n");
                    }catch(java.io.IOException error){android.util.Log.w("WeekPreparation","Could not save sample",error);}
                },"WeekPreparation").start();
            }
            int target=newCommand ? m.optInt("week") : (requestedWeek==null ? selected : requestedWeek);
            boolean animate=newCommand && m.optBoolean("smooth");
            requestedWeek=animate ? Integer.valueOf(target) : null;
            engine.position(target,previousCount,previousToday,animate);
        }
        if(m.optBoolean("visible"))box.postOnAnimation(()->{
            if(active==this && model.optBoolean("visible"))call("displayed("+model.optBoolean("interactive",true)+")");
        });
    }
    private void feed(MotionEvent e,int action){
        int[] pos=new int[2];box.getLocationOnScreen(pos);
        MotionEvent copy=MotionEvent.obtain(e);copy.setAction(action);copy.offsetLocation(e.getRawX()-e.getX()-pos[0],e.getRawY()-e.getY()-pos[1]);
        box.dispatchTouchEvent(copy);copy.recycle();
    }
    private boolean eligible(MotionEvent e){
        if(!model.optBoolean("visible")||!model.optBoolean("interactive",true)||!front.isShown()||!box.isShown())return false;
        int[] pos=new int[2];box.getLocationOnScreen(pos);
        float x=e.getRawX()-pos[0], y=e.getRawY()-pos[1];
        if(x<0||x>=box.getWidth()||y<0||y>=box.getHeight())return false;
        JSONArray nav=model.optJSONArray("nav");if(nav==null)return true;
        double s=pixelScale(model);
        return x<nav.optDouble(0)*s||x>nav.optDouble(2)*s||y<nav.optDouble(1)*s||y>nav.optDouble(3)*s;
    }
    private String webPoint(float x, float y) {
        int[] pos = new int[2];
        front.getLocationOnScreen(pos);
        double scale = pixelScale(model);
        return ((x - pos[0]) / scale) + "," + ((y - pos[1]) / scale);
    }

    private void forgetHold() {
        box.removeCallbacks(checkHold);
        if (holdDown != null) {
            holdDown.recycle();
            holdDown = null;
        }
    }

    // The pager owns the stream. Only a stationary press on an editable grid
    // cell may transfer it. A late WebView reply cannot claim a newer gesture.
    private void checkGridHold() {
        if (holdDown == null || !eligible(holdDown)) return;
        int id = gesture, week = selected, commandRevision = revision;
        String point = webPoint(downX, downY);
        String probe = "window.__nativeWeeks?.token===" + JSONObject.quote(token)
            + " && window.__nativeWeeks.canEdit(" + week + "," + point + ")";
        front.evaluateJavascript(probe, result -> {
            if (active != this || id != gesture || holdDown == null || selected != week
                    || revision != commandRevision || !eligible(holdDown) || !"true".equals(result)) return;
            feed(holdDown, MotionEvent.ACTION_CANCEL);
            forgetHold();
            owner = TouchOwner.EDITOR;
            call("beginEdit(" + week + "," + point + ")");
        });
    }

    private boolean dispatchPagerTouch(MotionEvent event) {
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            box.stop();
            if (owner == TouchOwner.EDITOR) call("cancelEdit()");
            forgetHold();
            gesture++;
            owner = eligible(event) ? TouchOwner.PAGER : TouchOwner.WINDOW;
            // Once a finger takes over a programmatic jump, the header follows
            // the native pager again, including an interrupted settling motion.
            if(owner==TouchOwner.PAGER && requestedWeek!=null){
                requestedWeek=null;
                call("selected("+selected+","+revision+")");
            }
            if (owner == TouchOwner.PAGER && model.optBoolean("grid")) {
                downX = event.getRawX();
                downY = event.getRawY();
                holdDown = MotionEvent.obtain(event);
                box.postDelayed(checkHold, Math.max(0, event.getDownTime() + 450 - android.os.SystemClock.uptimeMillis()));
            }
        }
        if (owner == TouchOwner.WINDOW) return false;
        boolean terminal = action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL;
        if (owner == TouchOwner.EDITOR) {
            if (action == MotionEvent.ACTION_MOVE)
                call("moveEdit(" + webPoint(event.getRawX(), event.getRawY()) + ")");
            else if (terminal || action == MotionEvent.ACTION_POINTER_DOWN) {
                call(action == MotionEvent.ACTION_UP ? "endEdit()" : "cancelEdit()");
                // After cancelling a multi-touch edit consume its remaining
                // events, since the original pager stream has already ended.
                owner = TouchOwner.CONSUMED;
            }
        } else if (owner == TouchOwner.PAGER) {
            if (holdDown != null && (terminal || action == MotionEvent.ACTION_POINTER_DOWN
                    || (action == MotionEvent.ACTION_MOVE && Math.max(Math.abs(event.getRawX()-downX), Math.abs(event.getRawY()-downY))
                         >= Math.min(ViewConfiguration.get(activity).getScaledTouchSlop(),
                                     (float)(5 * pixelScale(model)))))) forgetHold();
            feed(event, event.getAction());
        }
        if (terminal) { owner = TouchOwner.WINDOW; forgetHold(); }
        return true;
    }
    private void installTouch(){
        Window win=activity.getWindow();original=win.getCallback();
        proxy=(Window.Callback)Proxy.newProxyInstance(Window.Callback.class.getClassLoader(),new Class[]{Window.Callback.class},(p,method,args)->{
            if(method.getName().equals("dispatchTouchEvent")){
                if (dispatchPagerTouch((MotionEvent) args[0])) return true;
            }
            try{return method.invoke(original,args);}catch(InvocationTargetException e){throw e.getCause();}
        });
        win.setCallback(proxy);
        front.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener(){
            public void onViewAttachedToWindow(View v){}
            public void onViewDetachedFromWindow(View v){v.removeOnAttachStateChangeListener(this);destroy();}
        });
    }
    private void destroy(){
        if(active!=this)return;
        forgetHold();
        if(owner == TouchOwner.EDITOR)call("cancelEdit()");
        if(activity.getWindow().getCallback()==proxy)activity.getWindow().setCallback(original);
        parent.removeView(box);for(Map.Entry<View,android.graphics.drawable.Drawable> e:backgrounds.entrySet())e.getKey().setBackground(e.getValue());active=null;
    }
}
