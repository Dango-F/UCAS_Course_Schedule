package cn.lakeside.weekpager;

import android.content.Context;
import cn.lakeside.nativeweeks.*;
import java.util.*;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import androidx.recyclerview.widget.RecyclerView;
import androidx.viewpager2.widget.ViewPager2;

/** Android host for semester-bounded pages. The renderer owns the course model. */
public final class TeachingWeekPager extends FrameLayout {
    private final ViewPager2 pager;
    private final WeekLayer.Events pages;
    private final Map<Integer,WeekScene> content=new HashMap<>();
    private final Set<CourseWeekLayout> bound=new HashSet<>();
    public void updatePages(Map<Integer,WeekScene> next){
        content.clear();content.putAll(next);
        for(CourseWeekLayout v:bound)v.bind(v.week(),content.get(v.week()));
    }
    private final WeekAdapter adapter = new WeekAdapter();
    private int weekCount;

    public TeachingWeekPager(Context context, int count, int initialWeek, WeekLayer.Events pages) {
        super(context);
        if (count < 1) throw new IllegalArgumentException("Empty semester");
        this.pages = pages;
        weekCount = count;
        pager = new ViewPager2(context);
        pager.setOffscreenPageLimit(1);
        pager.setAdapter(adapter);
        selectWeek(initialWeek, false);
        pager.registerOnPageChangeCallback(new ViewPager2.OnPageChangeCallback() {
            @Override public void onPageScrolled(int index,float fraction,int pixels) {
                pages.optics(index+1d+fraction);
            }
            @Override public void onPageSelected(int index) { pages.select(index + 1); }
            @Override public void onPageScrollStateChanged(int state) { pages.motion(state != ViewPager2.SCROLL_STATE_IDLE); }
        });
        addView(pager, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
    }

    public void selectWeek(int week, boolean animate) {
        int index = Math.min(weekCount, Math.max(1, week)) - 1;
        if (pager.getCurrentItem() == index && pager.getScrollState() == ViewPager2.SCROLL_STATE_IDLE) {
            pages.select(index + 1);
            pages.motion(false);
            return;
        }
        pager.setCurrentItem(index, animate);
    }

    public void reload(int count, int week) {
        if (count < 1) throw new IllegalArgumentException("Empty semester");
        weekCount = count;
        adapter.notifyDataSetChanged();
        selectWeek(week, false);
    }

    private static final class Holder extends RecyclerView.ViewHolder {
        Holder(View view) { super(view); }
    }
    private final class WeekAdapter extends RecyclerView.Adapter<Holder> {
        @Override public void onViewRecycled(Holder h){bound.remove((CourseWeekLayout)h.itemView);}
        @Override public int getItemCount() { return weekCount; }
        @Override public Holder onCreateViewHolder(ViewGroup parent, int type) {
            View view = new CourseWeekLayout(parent.getContext(),pages);
            view.setLayoutParams(new RecyclerView.LayoutParams(-1, -1));
            return new Holder(view);
        }
        @Override public void onBindViewHolder(Holder holder, int index) {
            CourseWeekLayout page=(CourseWeekLayout)holder.itemView;bound.add(page);page.bindPage(index+1,content.get(index+1));
        }
    }
}
