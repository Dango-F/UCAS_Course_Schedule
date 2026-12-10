package cn.lakeside.nativeweeks;
import android.app.Activity;
import android.content.Context;
import android.view.View;
import android.webkit.WebView;
import cn.lakeside.weekpager.TeachingWeekPager;
import org.json.JSONObject;
public final class PagerFactory{
    public static WeekLayer.Engine create(Activity a, JSONObject initial,WeekLayer.Events events){
        int count=initial.optInt("count");
        TeachingWeekPager pager=new TeachingWeekPager(a,count,initial.optInt("week"),events);
        return new WeekLayer.Engine(){
            int total=count;
            public void pages(java.util.Map<Integer,WeekScene> data){pager.updatePages(data);}
            public View view(){return pager;}
            public void position(int week,int n,int ignored,boolean smooth){
                if(total!=n){total=n;pager.reload(n,week);}else pager.selectWeek(week,smooth);
            }
        };
    }
}
