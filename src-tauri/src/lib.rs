mod activity;
mod adapters;
mod appearance;
mod character_salary;
mod character_window;
mod commands;
mod daily_learning;
mod database;
mod diagnostics;
mod file_drop;
mod host_metrics;
mod keyboard;
mod learning;
mod learning_window;
mod notes;
mod notes_export;
mod notes_window;
mod pointer_companion;
mod progression;
mod quiet_space;
mod runner_skins;
mod salary;
mod screen_space;
mod tray;
mod tray_widgets;
mod whip;
mod window_lifecycle;
mod window_pointer;
mod xp_boost;

use database::AppState;
use tauri::Manager;
use tracing_subscriber::EnvFilter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::from_default_env().add_directive("rundev=info".parse().unwrap()),
        )
        .init();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_menu_event(|app, event| match event.id().as_ref() {
            "character-follow-pointer" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = character_window::toggle_pointer_following(&app).await {
                        tracing::warn!(%error, "Character pointer following toggle failed");
                    }
                });
            }
            "character-roam-monitor" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = character_window::toggle_roaming(app).await {
                        tracing::warn!(%error, "Character roaming toggle failed");
                    }
                });
            }
            "character-context-hide" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = app.state::<AppState>();
                    if let Err(error) =
                        character_window::set_visible(false, app.clone(), state).await
                    {
                        tracing::warn!(%error, "Character window hide failed");
                    }
                });
            }
            _ => {}
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let app_data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&app_data_dir)?;
            diagnostics::init(&app_data_dir)?;
            let database_url = format!("sqlite://{}", app_data_dir.join("rundev.db").display());
            let pool = tauri::async_runtime::block_on(database::connect(&database_url))?;
            let selected_runner = tauri::async_runtime::block_on(runner_skins::selection(&pool))
                .map_err(std::io::Error::other)?;
            tray::set_runner(&selected_runner.runner_id, &selected_runner.skin_id);
            app.manage(AppState { pool: pool.clone() });
            let restore_app = app.handle().clone();
            let restore_pool = pool.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(error) = character_window::restore(&restore_app, &restore_pool).await {
                    tracing::warn!(%error, "Character window state restoration failed");
                }
            });
            character_window::start_pointer_follower(app.handle().clone());
            activity::start(pool.clone(), app.handle().clone());
            keyboard::start(pool.clone(), app.handle().clone());
            host_metrics::start(app.handle().clone());
            tauri::async_runtime::spawn(adapters::claude::serve(pool.clone()));
            adapters::usage_limits::start(pool.clone(), app.handle().clone());
            let codex_pool = pool.clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    if adapters::codex::is_enabled(&codex_pool)
                        .await
                        .unwrap_or(false)
                    {
                        if let Err(error) = adapters::codex::sync(&codex_pool).await {
                            tracing::warn!(%error, "Codex usage synchronization failed");
                        }
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(300)).await;
                }
            });
            let cursor_pool = pool.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(15)).await;
                loop {
                    if adapters::cursor::automatic_sync_allowed(&cursor_pool)
                        .await
                        .unwrap_or(false)
                    {
                        if let Err(error) = adapters::cursor::sync(&cursor_pool).await {
                            tracing::warn!(%error, "Cursor usage synchronization failed");
                        }
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(60)).await;
                }
            });
            tray::create(app)?;
            character_salary::start(app.handle().clone())?;
            Ok(())
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)
                if window.label() == "notes" =>
            {
                notes_window::moved(window.app_handle());
            }
            tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)
                if window.label() == "character" =>
            {
                character_salary::position(window.app_handle());
            }
            tauri::WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                if window.label() == "notes" {
                    use tauri::Emitter;
                    let _ = window.emit("rundev-notes-close", ());
                } else if window.label() == "main" {
                    window_lifecycle::hide_main(window.app_handle());
                } else if window.label() == "character" {
                    let app = window.app_handle().clone();
                    tauri::async_runtime::spawn(async move {
                        let state = app.state::<AppState>();
                        let _ = character_window::set_visible(false, app.clone(), state).await;
                    });
                }
            }
            tauri::WindowEvent::Focused(false) if window.label() == "main" => {
                window_lifecycle::main_blurred(window.app_handle());
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            notes_window::open_notes,
            commands::get_tray_widgets,
            commands::set_tray_widgets,
            notes_window::get_note,
            notes_window::save_note,
            notes_window::export_note,
            notes_window::set_note_mode,
            notes_window::hide_notes,
            commands::get_activity_apps,
            commands::set_activity_app,
            commands::reset_activity_apps,
            commands::discover_activity_apps,
            learning_window::open_learning,
            commands::open_learning_practice,
            commands::answer_learning_practice,
            commands::next_learning_practice,
            commands::get_daily_learning,
            commands::answer_daily_learning,
            commands::next_daily_learning,
            learning_window::take_learning_request,
            commands::get_learning_completions,
            commands::get_learning_stats,
            commands::record_learning_completions,
            learning_window::open_learning_reference,
            commands::get_accent_theme,
            commands::set_accent_theme,
            commands::get_salary_settings,
            commands::save_salary_settings,
            commands::get_salary_snapshot,
            commands::get_daily_summary,
            commands::get_focus_activity_today,
            commands::get_activity_history,
            commands::get_character_state,
            commands::get_ai_usage_today,
            commands::get_account_usage_limits,
            commands::set_codex_usage_enabled,
            commands::preview_codex_account,
            commands::connect_codex_account,
            commands::grant_cursor_usage_consent,
            commands::preview_cursor_account,
            commands::connect_cursor_account,
            commands::disconnect_cursor_account,
            commands::get_cursor_usage,
            commands::refresh_cursor_usage,
            commands::preview_claude_connection,
            commands::connect_claude,
            commands::disconnect_claude,
            commands::get_claude_usage_today,
            commands::get_ai_activity_status,
            commands::get_keyboard_activity_today,
            commands::open_keyboard_permission_settings,
            commands::reset_keyboard_permission,
            commands::open_diagnostics_folder,
            commands::get_runner_selection,
            commands::set_runner_selection,
            commands::get_runner_skin_collection,
            commands::equip_runner_skin,
            character_window::get_state,
            quiet_space::get_quiet_space_settings,
            quiet_space::set_quiet_space_enabled,
            character_window::set_visible,
            character_window::set_pointer_following,
            character_window::get_follow_preferences,
            character_window::set_follow_preferences,
            character_window::save_position,
            character_window::show_context_menu,
            character_window::begin_character_drag,
            character_window::end_character_drag,
            character_window::resize_character_window,
            character_window::finish_character_resize,
            character_window::begin_character_file_drop,
            character_window::end_character_file_drop,
            character_window::trash_dropped_files,
            character_window::toggle_roaming,
            commands::get_system_stats,
            commands::set_host_metrics_mode,
            commands::set_system_panel_expanded,
            commands::set_main_window_content_height,
            commands::get_whip_stats,
            commands::record_whip,
            commands::preview_xp_coupon,
            commands::redeem_xp_coupon,
            commands::get_xp_boost_status,
            commands::get_trait_progress,
            commands::upgrade_trait,
            commands::get_activity_stats
        ])
        .build(tauri::generate_context!())
        .expect("error while building RunDev");

    app.run(|_, event| match event {
        // Disposing the last view must not terminate the tray/background collectors.
        tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } => api.prevent_exit(),
        tauri::RunEvent::Ready => diagnostics::heartbeat("app"),
        tauri::RunEvent::Resumed => {
            diagnostics::record("app_event_loop_resumed", &[]);
            diagnostics::heartbeat("app");
        }
        tauri::RunEvent::Exit => diagnostics::mark_clean_exit(),
        _ => {}
    });
}
