package com.lakeside.widget

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import java.util.Locale

internal enum class WidgetBackgroundSettings {
    HONOR_HUAWEI, XIAOMI, SAMSUNG, OPPO, VIVO, GENERIC;

    private fun appLabel(context: Context): String = context.applicationInfo.loadLabel(context.packageManager).toString()

    fun guide(context: Context): String {
        val label = "「${appLabel(context)}」"
        return when (this) {
            HONOR_HUAWEI -> "在「应用启动管理」找到$label，关闭自动管理，开启「允许后台活动」。"
            XIAOMI -> "将${label}的应用电池设置设为「无限制」。"
            SAMSUNG -> "在「后台使用限制」中，将$label 加入「从不自动休眠的应用」。"
            OPPO -> "在耗电管理中选择$label，开启「允许后台活动」。"
            VIVO -> "在后台耗电管理中选择$label，允许后台运行。"
            GENERIC -> "打开${label}的电池或耗电设置，允许后台使用。有「无限制」选项时可选择它。"
        }
    }

    fun reminderGuide(context: Context): String = if (this == HONOR_HUAWEI) {
        "在「应用启动管理」中关闭「${appLabel(context)}」的自动管理，允许自启动、关联启动和后台活动。"
    } else guide(context)

    private fun vendorPages(context: Context): List<Intent> = when (this) {
        HONOR_HUAWEI -> listOf(
            Intent("hihonor.intent.action.HSM_STARTUPAPP_MANAGER").setPackage("com.hihonor.systemmanager"),
            Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
            Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity")
        )
        XIAOMI -> listOf(Intent("miui.intent.action.HIDDEN_APPS_CONFIG_ACTIVITY").setPackage("com.miui.powerkeeper")
            .putExtra("package_name", context.packageName).putExtra("package_label", appLabel(context)))
        SAMSUNG -> listOf("com.samsung.android.lool", "com.samsung.android.sm_cn").map {
            Intent("com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY").setPackage(it).putExtra("activity_type", 2)
        }
        OPPO -> listOf(Intent().setClassName("com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity"))
        VIVO -> listOf(Intent().setClassName("com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"))
        GENERIC -> emptyList()
    }

    fun open(context: Context): Boolean {
        val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
        // Launch directly: package visibility can hide OEM activities from resolveActivity().
        for (page in vendorPages(context) + details) {
            try {
                context.startActivity(page.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: ActivityNotFoundException) { continue }
              catch (_: SecurityException) { continue }
            if (page === details) {
                Toast.makeText(context, "在${appLabel(context)}的电池或耗电设置中允许后台运行", Toast.LENGTH_LONG).show()
            }
            return true
        }
        return false
    }

    companion object {
        fun current(): WidgetBackgroundSettings {
            for (name in listOf(Build.BRAND, Build.MANUFACTURER)) {
                when (name.lowercase(Locale.ROOT)) {
                    "honor", "huawei" -> return HONOR_HUAWEI
                    "xiaomi", "redmi", "poco" -> return XIAOMI
                    "samsung" -> return SAMSUNG
                    "oppo", "realme", "oneplus" -> return OPPO
                    "vivo", "iqoo" -> return VIVO
                }
            }
            return GENERIC
        }
    }
}
