import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";
import { $el } from "/scripts/ui.js";
import { RopePhysicsManager } from "./RopePhysics.js";

// Constants for link render types - match LiteGraph's order
const STRAIGHT_LINK = 0;
const LINEAR_LINK = 1;
const SPLINE_LINK = 2;
const DROOPY_LINK = 975177719; // Randomly generated unique ID for Droopy link type
const HIDDEN_LINK = 4;

// Helper function to create a decimal number input that preserves decimal points while typing
function createDecimalInput(settingId, label, min, max, decimals, defaultValue, onChangeCallback) {
    return (value) => {
        // Get the current value from settings or use the passed value or default
        let currentValue = value;
        if (currentValue === undefined || currentValue === null || isNaN(currentValue)) {
            // Try to get from settings
            if (app.extensionManager?.setting?.get) {
                currentValue = app.extensionManager.setting.get(settingId);
            }
            // Still invalid? Use default
            if (currentValue === undefined || currentValue === null || isNaN(currentValue)) {
                currentValue = defaultValue;
            }
        }
        
        const inputElement = $el("input", {
            type: "text",
            value: parseFloat(currentValue).toFixed(decimals),
            style: { width: "100px" },
            oninput: function(e) {
                const val = this.value;
                // Allow typing decimal points and negative for some fields
                if (val.match(/^-?\d*\.?\d*$/)) {
                    const numVal = parseFloat(val);
                    if (!isNaN(numVal) && numVal >= min && numVal <= max) {
                        // Update the setting value
                        app.extensionManager.setting.set(settingId, numVal);
                        if (onChangeCallback) {
                            onChangeCallback(numVal);
                        }
                    }
                }
            },
            onblur: function(e) {
                // Format on blur
                const val = parseFloat(this.value);
                if (!isNaN(val) && val >= min && val <= max) {
                    this.value = val.toFixed(decimals);
                } else {
                    // Revert to current setting value
                    const settingValue = app.extensionManager.setting.get(settingId) ?? defaultValue;
                    this.value = parseFloat(settingValue).toFixed(decimals);
                }
            }
        });
        
        return $el("tr", [
            $el("td", [
                $el("label", { textContent: label })
            ]),
            $el("td", [inputElement])
        ]);
    };
}

app.registerExtension({
    name: "DroopyNoodles",
    
    // Define settings for the extension
    settings: [
        {
            id: "DroopyNoodles.Gravity",
            name: "Gravity",
            type: createDecimalInput("DroopyNoodles.Gravity", "Gravity", 0, 2, 2, 0.3, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ gravity: value });
                }
            }),
            defaultValue: 0.3,
            tooltip: "Downward force applied to the rope links (0-2)"
        },
        {
            id: "DroopyNoodles.Damping",
            name: "Damping",
            type: createDecimalInput("DroopyNoodles.Damping", "Damping", 0.6, 1, 3, 0.900, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ damping: value });
                }
            }),
            defaultValue: 0.900,
            tooltip: "Energy loss factor - lower values make links more bouncy (0.6-1)"
        },
        {
            id: "DroopyNoodles.Stiffness",
            name: "Stiffness",
            type: createDecimalInput("DroopyNoodles.Stiffness", "Stiffness", 0, 2, 2, 0.95, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ stiffness: value });
                }
            }),
            defaultValue: 0.95,
            tooltip: "Rope rigidity - higher values make links less stretchy (0-2)"
        },
        {
            id: "DroopyNoodles.Segments",
            name: "Segments",
            type: "number",
            defaultValue: 40,
            tooltip: "Number of rope segments - higher values are smoother but use more CPU (5-50)",
            attrs: {
                min: 5,
                max: 50,
                step: 1
            },
            onChange: (value) => {
                if (app.canvas?.ropePhysics) {
                    // For segments, we need to recreate the ropes
                    app.canvas.ropePhysics.setGlobalOptions({ segments: parseInt(value) || 40 });
                    app.canvas.ropePhysics.clear();
                    app.canvas.setDirty(false, true);
                }
            }
        },
        {
            id: "DroopyNoodles.Mass",
            name: "Mass",
            type: createDecimalInput("DroopyNoodles.Mass", "Mass", 0.1, 2, 2, 0.8, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ mass: value });
                }
            }),
            defaultValue: 0.8,
            tooltip: "Particle mass affecting gravity response (0.1-2)"
        },
        {
            id: "DroopyNoodles.CollisionEnabled",
            name: "Enable Collision Detection",
            type: "boolean",
            defaultValue: true,
            tooltip: "Whether links should collide with and drape over nodes",
            onChange: (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setCollisionEnabled(value);
                }
            }
        },
        {
            id: "DroopyNoodles.Iterations",
            name: "Solver Iterations",
            type: "number",
            defaultValue: 8,
            tooltip: "Constraint solver iterations - higher values are more stable but use more CPU (1-20)",
            attrs: {
                min: 1,
                max: 20,
                step: 1
            },
            onChange: (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ iterations: value });
                }
            }
        },
        {
            id: "DroopyNoodles.DebugMode",
            name: "Debug Mode",
            type: "boolean",
            defaultValue: false,
            tooltip: "Show rope segments and collision info for debugging",
            onChange: (value) => {
                if (app.canvas) {
                    app.canvas.ropeDebugMode = value;
                    app.canvas.setDirty(true, true);
                }
            }
        },
        {
            id: "DroopyNoodles.GradualLengthAdjust",
            name: "Gradual Length Adjustment",
            type: "boolean",
            defaultValue: true,
            tooltip: "Gradually adjust link length instead of resetting when nodes move",
            onChange: (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ gradualLengthAdjust: value });
                }
            }
        },
        {
            id: "DroopyNoodles.LengthMultiplier",
            name: "Link Length Multiplier",
            type: createDecimalInput("DroopyNoodles.LengthMultiplier", "Link Length Multiplier", 0.0, 2.0, 2, 1.1, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ lengthMultiplier: value });
                }
            }),
            defaultValue: 1.1,
            tooltip: "Target rope length as multiplier of direct distance (0.0-2.0)"
        },
        {
            id: "DroopyNoodles.LengthAdjustSpeed",
            name: "Length Adjust Speed",
            type: createDecimalInput("DroopyNoodles.LengthAdjustSpeed", "Length Adjust Speed", 0.01, 2.0, 3, 0.05, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ lengthAdjustSpeed: value });
                }
            }),
            defaultValue: 0.05,
            tooltip: "How quickly the rope adjusts to target length (0.01-2.0)"
        },
        {
            id: "DroopyNoodles.StretchThreshold",
            name: "Stretch Detection Threshold",
            type: createDecimalInput("DroopyNoodles.StretchThreshold", "Stretch Detection Threshold", 1.1, 3.0, 2, 1.5, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ stretchThreshold: value });
                }
            }),
            defaultValue: 1.5,
            tooltip: "Segment length multiplier to trigger correction (1.5 = 50% longer than average)"
        },
        {
            id: "DroopyNoodles.StretchCorrectionForce",
            name: "Stretch Correction Force",
            type: createDecimalInput("DroopyNoodles.StretchCorrectionForce", "Stretch Correction Force", 0.0, 8.0, 2, 6.0, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ stretchCorrectionForce: value });
                }
            }),
            defaultValue: 6.0,
            tooltip: "Force applied perpendicular to stretched segments (0-8)"
        },
        {
            id: "DroopyNoodles.CanvasInertiaEnabled",
            name: "Canvas Panning Inertia",
            type: "boolean",
            defaultValue: true,
            tooltip: "Apply inertia forces to ropes when panning the canvas"
        },
        {
            id: "DroopyNoodles.CanvasInertiaForce",
            name: "Canvas Inertia Force",
            type: createDecimalInput("DroopyNoodles.CanvasInertiaForce", "Canvas Inertia Force", 0.0, 2.0, 3, 0.005, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ canvasInertiaForce: value });
                }
            }),
            defaultValue: 0.005,
            tooltip: "Strength of inertia force when panning (0.0-2.0)"
        },
        {
            id: "DroopyNoodles.ExecutionEffect",
            name: "Execution Effect",
            type: "combo",
            options: [
                { value: 0, text: "None" },
                { value: 1, text: "Continuous Wave" },
                // { value: 2, text: "Pulse Glow" },
                { value: 3, text: "Electric Arc" }
            ],
            defaultValue: 0,
            tooltip: "Visual effect for ropes connected to executing nodes"
        },
        {
            id: "DroopyNoodles.ExecutionEffectStrength",
            name: "Effect Strength",
            type: createDecimalInput("DroopyNoodles.ExecutionEffectStrength", "Effect Strength", 0.0, 2.0, 2, 1.0, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ executionEffectStrength: value });
                }
            }),
            defaultValue: 1.0,
            tooltip: "Strength of the execution effect (0.0-2.0)"
        },
        {
            id: "DroopyNoodles.ExecutionWaveSpeed",
            name: "Wave Speed",
            type: createDecimalInput("DroopyNoodles.ExecutionWaveSpeed", "Wave Speed", 0.1, 5.0, 2, 1.0, (value) => {
                if (app.canvas?.ropePhysics) {
                    app.canvas.ropePhysics.setGlobalOptions({ executionWaveSpeed: value });
                }
            }),
            defaultValue: 1.0,
            tooltip: "Speed of wave effects (0.1-5.0)"
        },
        {
            id: "DroopyNoodles.ZResetDefaults",
            name: "Reset All Settings",
            type: () => {
                return $el("tr", [
                    $el("td", { colspan: 2, style: { textAlign: "center", paddingTop: "10px" } }, [
                        $el("button", {
                            textContent: "Reset All DroopyNoodles Settings to Defaults",
                            style: {
                                padding: "8px 16px",
                                backgroundColor: "#d73502",
                                color: "white",
                                border: "none",
                                borderRadius: "4px",
                                cursor: "pointer",
                                fontSize: "14px",
                                fontWeight: "bold"
                            },
                            onmouseover: function() {
                                this.style.backgroundColor = "#b82d02";
                            },
                            onmouseout: function() {
                                this.style.backgroundColor = "#d73502";
                            },
                            onclick: function() {
                                if (confirm("Are you sure you want to reset all DroopyNoodles settings to their default values?")) {
                                    // Reset all DroopyNoodles settings
                                    const defaults = {
                                        'DroopyNoodles.Gravity': 0.3,
                                        'DroopyNoodles.Damping': 0.900,
                                        'DroopyNoodles.Stiffness': 0.95,
                                        'DroopyNoodles.Segments': 40,
                                        'DroopyNoodles.Mass': 0.8,
                                        'DroopyNoodles.CollisionEnabled': true,
                                        'DroopyNoodles.Iterations': 8,
                                        'DroopyNoodles.DebugMode': false,
                                        'DroopyNoodles.GradualLengthAdjust': true,
                                        'DroopyNoodles.LengthMultiplier': 1.1,
                                        'DroopyNoodles.LengthAdjustSpeed': 0.05,
                                        'DroopyNoodles.StretchThreshold': 1.5,
                                        'DroopyNoodles.StretchCorrectionForce': 6.0,
                                        'DroopyNoodles.CanvasInertiaEnabled': true,
                                        'DroopyNoodles.CanvasInertiaForce': 0.005,
                                        'DroopyNoodles.ExecutionEffect': 0,
                                        'DroopyNoodles.ExecutionEffectStrength': 1.0,
                                        'DroopyNoodles.ExecutionWaveSpeed': 1.0
                                    };
                                    
                                    // Apply all defaults
                                    for (const [key, value] of Object.entries(defaults)) {
                                        app.extensionManager.setting.set(key, value);
                                    }
                                    
                                    // Update the rope physics if it exists
                                    if (app.canvas?.ropePhysics) {
                                        app.canvas.ropePhysics.setGlobalOptions({
                                            gravity: defaults['DroopyNoodles.Gravity'],
                                            damping: defaults['DroopyNoodles.Damping'],
                                            stiffness: defaults['DroopyNoodles.Stiffness'],
                                            segments: defaults['DroopyNoodles.Segments'],
                                            mass: defaults['DroopyNoodles.Mass'],
                                            collisionEnabled: defaults['DroopyNoodles.CollisionEnabled'],
                                            iterations: defaults['DroopyNoodles.Iterations'],
                                            gradualLengthAdjust: defaults['DroopyNoodles.GradualLengthAdjust'],
                                            lengthMultiplier: defaults['DroopyNoodles.LengthMultiplier'],
                                            lengthAdjustSpeed: defaults['DroopyNoodles.LengthAdjustSpeed'],
                                            stretchThreshold: defaults['DroopyNoodles.StretchThreshold'],
                                            stretchCorrectionForce: defaults['DroopyNoodles.StretchCorrectionForce'],
                                            canvasInertiaEnabled: defaults['DroopyNoodles.CanvasInertiaEnabled'],
                                            canvasInertiaForce: defaults['DroopyNoodles.CanvasInertiaForce'],
                                            executionEffect: defaults['DroopyNoodles.ExecutionEffect'],
                                            executionEffectStrength: defaults['DroopyNoodles.ExecutionEffectStrength'],
                                            executionWaveSpeed: defaults['DroopyNoodles.ExecutionWaveSpeed']
                                        });
                                        
                                        // Clear and reset ropes
                                        app.canvas.ropePhysics.clear();
                                        app.canvas.setDirty(false, true);
                                    }
                                    
                                    // Update debug mode
                                    if (app.canvas) {
                                        app.canvas.ropeDebugMode = defaults['DroopyNoodles.DebugMode'];
                                    }
                                    
                                    alert("All DroopyNoodles settings have been reset to defaults. Please refresh the settings dialog to see the updated values.");
                                }
                            }
                        })
                    ])
                ]);
            },
            defaultValue: null,
            tooltip: "Reset all DroopyNoodles settings to their default values"
        }
    ],
    
    async init() {
        // Add Droopy to LiteGraph modes early
        if (window.LiteGraph && !LiteGraph.LINK_RENDER_MODES.includes("Droopy")) {
            LiteGraph.LINK_RENDER_MODES.push("Droopy");
            LiteGraph.DROOPY_LINK = DROOPY_LINK;
        }
    },

    async setup() {
        // Wait for LiteGraph to be available
        if (!window.LiteGraph || !window.LGraphCanvas) {
            return;
        }

        // Ensure Droopy is in the link render modes
        if (!LiteGraph.LINK_RENDER_MODES.includes("Droopy")) {
            LiteGraph.LINK_RENDER_MODES.push("Droopy");
            LiteGraph.DROOPY_LINK = DROOPY_LINK;
        }

        // Initialize default values for settings if they haven't been set
        const initializeDefaultValue = (id, defaultValue) => {
            if (app.extensionManager?.setting?.get && app.extensionManager?.setting?.set) {
                const currentValue = app.extensionManager.setting.get(id);
                // If the value is exactly 1 (the ComfyUI default for uninitialized numbers), set our default
                if (currentValue === 1 || currentValue === undefined || currentValue === null) {
                    app.extensionManager.setting.set(id, defaultValue);
                }
            }
        };

        // Set defaults after a short delay to ensure settings are loaded
        setTimeout(() => {
            initializeDefaultValue('DroopyNoodles.Gravity', 0.3);
            initializeDefaultValue('DroopyNoodles.Damping', 0.995);
            initializeDefaultValue('DroopyNoodles.Stiffness', 0.95);
            initializeDefaultValue('DroopyNoodles.Mass', 0.8);
            initializeDefaultValue('DroopyNoodles.Segments', 20);
            initializeDefaultValue('DroopyNoodles.Iterations', 8);
            initializeDefaultValue('DroopyNoodles.DebugMode', false);
            initializeDefaultValue('DroopyNoodles.GradualLengthAdjust', false);
            initializeDefaultValue('DroopyNoodles.LengthMultiplier', 1.1);
            initializeDefaultValue('DroopyNoodles.LengthAdjustSpeed', 0.05);
            initializeDefaultValue('DroopyNoodles.StretchThreshold', 1.5);
            initializeDefaultValue('DroopyNoodles.StretchCorrectionForce', 0.5);
        }, 100);
        
        // Set up execution event listeners
        if (api) {
            api.addEventListener('executing', (e) => {
                if (app.canvas) {
                    app.canvas.setDirty(false, true);
                }
            });
            
            api.addEventListener('progress', (e) => {
                if (app.canvas) {
                    app.canvas.setDirty(false, true);
                }
            });
            
            api.addEventListener('executed', (e) => {
                if (app.canvas) {
                    app.canvas.setDirty(false, true);
                }
            });
        }

        // Add Droopy option to the settings
        const modifyLinkRenderSetting = () => {
            // Check if extensionManager is available (it's the workspace store)
            if (!app.extensionManager || !app.extensionManager.setting || !app.extensionManager.setting.settings) {
                setTimeout(modifyLinkRenderSetting, 100);
                return;
            }

            // Access the settings through extensionManager
            const settings = app.extensionManager.setting.settings;
            const linkRenderSetting = settings['Comfy.LinkRenderMode'];
            
            if (linkRenderSetting && linkRenderSetting.options) {
                // Check if Physics is already in the options
                const hasPhysics = linkRenderSetting.options.some(opt => 
                    (typeof opt === 'object' ? opt.value : opt) === DROOPY_LINK
                );

                if (!hasPhysics) {
                    // Add Physics option
                    linkRenderSetting.options.push({
                        value: DROOPY_LINK,
                        text: "Droopy"
                    });
                    
                    // Clear the timeout to prevent further retries
                    if (window.droopyNoodlesRetryTimeout) {
                        clearTimeout(window.droopyNoodlesRetryTimeout);
                        window.droopyNoodlesRetryTimeout = null;
                    }
                }
            } else {
                window.droopyNoodlesRetryTimeout = setTimeout(modifyLinkRenderSetting, 100);
            }
        };

        // Start the modification process with a max retry count
        let retryCount = 0;
        const maxRetries = 50; // 5 seconds max
        
        const tryModifyWithRetryLimit = () => {
            if (retryCount++ < maxRetries) {
                modifyLinkRenderSetting();
            }
        };
        
        tryModifyWithRetryLimit();

        // Store original methods
        const originalClear = LGraphCanvas.prototype.clear;
        const originalDrawConnections = LGraphCanvas.prototype.drawConnections;
        const originalRenderLink = LGraphCanvas.prototype.renderLink;
        const originalDrawFrameCanvas = LGraphCanvas.prototype.draw;
        const originalDrawFrontCanvas = LGraphCanvas.prototype.drawFrontCanvas;
        const originalProcessMouseMove = LGraphCanvas.prototype.processMouseMove;
        
        // We need to handle renderAllLinkSegments for rerouted links
        const originalDrawConnections_Internal = LGraphCanvas.prototype.drawConnections;

        // Helper function to find a bezier curve point - optimized for performance
        function findPointOnCurve(out, start, end, cp1, cp2, t) {
            const t2 = t * t;
            const t3 = t2 * t;
            const mt = 1 - t;
            const mt2 = mt * mt;
            const mt3 = mt2 * mt;
            const mt2t3 = 3 * mt2 * t;
            const mtt23 = 3 * mt * t2;

            out[0] = mt3 * start[0] + mt2t3 * cp1[0] + mtt23 * cp2[0] + t3 * end[0];
            out[1] = mt3 * start[1] + mt2t3 * cp1[1] + mtt23 * cp2[1] + t3 * end[1];
        }

        // Initialize rope physics on canvas creation
        LGraphCanvas.prototype.initializeRopePhysics = function() {
            if (!this.ropePhysics) {
                // Get settings values
                const getSettingValue = (id, defaultValue) => {
                    return app.extensionManager?.setting?.get?.(id) ?? defaultValue;
                };
                
                this.ropePhysics = new RopePhysicsManager({
                    segments: getSettingValue('DroopyNoodles.Segments', 20),
                    gravity: getSettingValue('DroopyNoodles.Gravity', 0.3),
                    damping: getSettingValue('DroopyNoodles.Damping', 0.995),
                    stiffness: getSettingValue('DroopyNoodles.Stiffness', 0.95),
                    iterations: getSettingValue('DroopyNoodles.Iterations', 8),
                    mass: getSettingValue('DroopyNoodles.Mass', 0.8),
                    collisionEnabled: getSettingValue('DroopyNoodles.CollisionEnabled', true),
                    gradualLengthAdjust: getSettingValue('DroopyNoodles.GradualLengthAdjust', false),
                    lengthMultiplier: getSettingValue('DroopyNoodles.LengthMultiplier', 1.1),
                    lengthAdjustSpeed: getSettingValue('DroopyNoodles.LengthAdjustSpeed', 0.05),
                    stretchThreshold: getSettingValue('DroopyNoodles.StretchThreshold', 1.5),
                    stretchCorrectionForce: getSettingValue('DroopyNoodles.StretchCorrectionForce', 0.5),
                    canvasInertiaEnabled: getSettingValue('DroopyNoodles.CanvasInertiaEnabled', true),
                    canvasInertiaForce: getSettingValue('DroopyNoodles.CanvasInertiaForce', 0.005)
                });
            }
            
            // Initialize debug mode state
            if (this.ropeDebugMode === undefined) {
                const getSettingValue = (id, defaultValue) => {
                    return app.extensionManager?.setting?.get?.(id) ?? defaultValue;
                };
                this.ropeDebugMode = getSettingValue('DroopyNoodles.DebugMode', false);
            }
        };

        // Override clear method to clear rope physics
        LGraphCanvas.prototype.clear = function() {
            originalClear.apply(this, arguments);
            
            // Clear rope physics
            if (this.ropePhysics) {
                this.ropePhysics.clear();
            }
        };

        // Override draw method to step physics simulation
        LGraphCanvas.prototype.draw = function(force_canvas, force_bg_canvas) {
            // Initialize physics if not already done
            if (!this.ropePhysics) {
                this.initializeRopePhysics();
            }
            
            // Initialize canvas offset tracking for inertia
            if (!this._previousCanvasOffset) {
                this._previousCanvasOffset = [this.ds.offset[0], this.ds.offset[1]];
                this._previousScale = this.ds.scale;
                this._canvasVelocity = [0, 0];
            }

            // Store current time for physics
            const now = performance.now();
            if (this.last_draw_time) {
                this.render_time = (now - this.last_draw_time) * 0.001;
            }
            this.last_draw_time = now;
            
            // Check if we're zooming (scale changed)
            const isZooming = Math.abs(this.ds.scale - this._previousScale) > 0.001;
            
            // Calculate canvas movement for inertia
            const canvasMovement = [
                this.ds.offset[0] - this._previousCanvasOffset[0],
                this.ds.offset[1] - this._previousCanvasOffset[1]
            ];
            
            // Update canvas velocity with some damping, but only if not zooming
            if (isZooming) {
                // Reset velocity during zoom to prevent inertia
                this._canvasVelocity[0] = 0;
                this._canvasVelocity[1] = 0;
            } else {
                const velocityDamping = 0.8;
                this._canvasVelocity[0] = this._canvasVelocity[0] * velocityDamping + canvasMovement[0] * (1 - velocityDamping);
                this._canvasVelocity[1] = this._canvasVelocity[1] * velocityDamping + canvasMovement[1] * (1 - velocityDamping);
            }
            
            // Store current offset and scale for next frame
            this._previousCanvasOffset[0] = this.ds.offset[0];
            this._previousCanvasOffset[1] = this.ds.offset[1];
            this._previousScale = this.ds.scale;

            // Reset dragging render counter at start of frame
            this._draggingRenderCounter = 0;
            
            // Check if we're dragging and ensure we have the right number of dragging ropes
            if (this.links_render_mode === DROOPY_LINK && this.ropePhysics && this.ropePhysics.isEnabled()) {
                const isDragging = this.linkConnector?.isConnecting || 
                                 (this.connecting_links && this.connecting_links.length > 0);
                
                if (isDragging) {
                    // Update mouse position for ALL dragging ropes
                    const mousePos = [this.graph_mouse[0], this.graph_mouse[1]];
                    
                    for (const ropeId of this.ropePhysics.getRopeIds()) {
                        if (ropeId.startsWith("_dragging_")) {
                            const rope = this.ropePhysics.getRope(ropeId);
                            if (rope && !rope.isDragging) {
                                // Mark as dragging if not already
                                rope.isDragging = true;
                            }
                            if (rope) {
                                // Only update the anchor end for physics pull, not visual end
                                rope.anchorEnd = [...mousePos];
                                // Don't update visualEnd - let physics handle it
                            }
                        }
                    }
                }
            }

            // Step rope physics simulation
            if (this.ropePhysics && this.ropePhysics.isEnabled() && this.render_time > 0) {
                // Limit physics delta time to prevent instability
                const deltaTime = Math.min(this.render_time * 60, 2); // Convert to ~60fps units, cap at 2

                // Collect visible node boundaries for collision detection
                let nodeRectangles;
                if (this.links_render_mode === DROOPY_LINK && this.visible_nodes) {
                    // Only rebuild if nodes have changed
                    const visibleNodeCount = this.visible_nodes.length;
                    if (!this._nodeRectanglesCache || this._nodeRectanglesCacheCount !== visibleNodeCount) {
                        this._nodeRectanglesCache = [];
                        this._nodeRectanglesCacheCount = visibleNodeCount;
                        
                        const titleHeight = LiteGraph.NODE_TITLE_HEIGHT || 30;
                        const collapsedWidth = LiteGraph.NODE_COLLAPSED_WIDTH || 80;
                        
                        for (const node of this.visible_nodes) {
                            if (node.pos && node.size) {
                                // Check if node is collapsed
                                if (node.flags && node.flags.collapsed) {
                                    // For collapsed nodes, use collapsed width and title bar height
                                    this._nodeRectanglesCache.push({
                                        x: node.pos[0] - 5,
                                        y: node.pos[1] - titleHeight,
                                        width: (node._collapsed_width || collapsedWidth) + 5,
                                        height: titleHeight,
                                        nodeId: node.id
                                    });
                                } else {
                                    // For expanded nodes, use full size
                                    this._nodeRectanglesCache.push({
                                        x: node.pos[0] - 5,
                                        y: node.pos[1] - titleHeight,
                                        width: node.size[0] + 5,
                                        height: node.size[1] + titleHeight,
                                        nodeId: node.id
                                    });
                                }
                            }
                        }
                        // Sort by Y position to process top nodes first
                        this._nodeRectanglesCache.sort((a, b) => a.y - b.y);
                    } else {
                        // Update positions of existing rectangles
                        const titleHeight = LiteGraph.NODE_TITLE_HEIGHT || 30;
                        const collapsedWidth = LiteGraph.NODE_COLLAPSED_WIDTH || 80;
                        let rectIndex = 0;
                        
                        for (const node of this.visible_nodes) {
                            if (node.pos && node.size && rectIndex < this._nodeRectanglesCache.length) {
                                const rect = this._nodeRectanglesCache[rectIndex];
                                rect.x = node.pos[0] - 5;
                                rect.y = node.pos[1] - titleHeight;
                                
                                if (node.flags && node.flags.collapsed) {
                                    rect.width = (node._collapsed_width || collapsedWidth) + 5;
                                    rect.height = titleHeight;
                                } else {
                                    rect.width = node.size[0] + 5;
                                    rect.height = node.size[1] + titleHeight;
                                }
                                rect.nodeId = node.id;
                                rectIndex++;
                            }
                        }
                    }
                    nodeRectangles = this._nodeRectanglesCache;
                }

                // Get executing nodes and their progress from the execution store
                const executingNodeData = [];
                
                // Cache the execution store lookup
                if (!this._executionStoreCache || this._executionStoreCacheTime < now - 100) {
                    this._executionStoreCache = null;
                    this._executionStoreCacheTime = now;
                    
                    // Try direct access first
                    if (window.__vueApp && window.__vueApp.config.globalProperties.$pinia) {
                        try {
                            const pinia = window.__vueApp.config.globalProperties.$pinia;
                            const executionStore = pinia._s.get('execution');
                            if (executionStore) {
                                this._executionStoreCache = executionStore;
                            }
                        } catch (e) {
                            console.log('[DroopyNoodles] Pinia access failed:', e);
                        }
                    }
                    
                    // Fallback to app.stores if available
                    if (!this._executionStoreCache && app.stores?.execution) {
                        this._executionStoreCache = app.stores.execution;
                    }
                }
                
                const nodeProgressStates = this._executionStoreCache?.nodeProgressStates;
                
                if (nodeProgressStates) {
                    
                    // Check all nodes with running state
                    for (const [nodeId, state] of Object.entries(nodeProgressStates)) {
                        if (state.state === 'running') {
                            const progress = state.max > 0 ? state.value / state.max : 0;
                            executingNodeData.push({
                                nodeId: nodeId,
                                progress: progress
                            });
                        }
                    }
                } else if (app.runningNodeId) {
                    // Fallback to legacy single executing node
                    const progress = app.nodeProgressState?.value && app.nodeProgressState?.max 
                        ? app.nodeProgressState.value / app.nodeProgressState.max 
                        : 0;
                    executingNodeData.push({
                        nodeId: app.runningNodeId,
                        progress: progress
                    });
                }
                
                // Override the isRopeConnectedToExecutingNode method
                if (!this.ropePhysics._hasOverriddenConnectionCheck) {
                    this.ropePhysics._hasOverriddenConnectionCheck = true;
                    this.ropePhysics.isRopeConnectedToExecutingNode = (ropeId, executingNodeIds) => {
                        // Parse the rope ID to get link ID
                        const linkId = ropeId.split('_')[0];
                        const link = this.graph?.links?.[linkId];
                        if (!link) return false;
                        
                        // Check if the target node (input side) is executing
                        // Handle both simple node IDs and subgraph node IDs (e.g., "123" or "456:789")
                        const targetId = String(link.target_id);
                        
                        // Direct match (most common case)
                        if (executingNodeIds.has(targetId)) {
                            return true;
                        }
                        
                        // Only check for subgraph pattern if necessary
                        const colonTargetId = ':' + targetId;
                        for (const execId of executingNodeIds) {
                            if (execId.endsWith(colonTargetId)) {
                                return true;
                            }
                        }
                        
                        return false;
                    };
                }
                
                // Pass canvas velocity and executing nodes for effects
                this.ropePhysics.step(deltaTime, nodeRectangles, this._canvasVelocity, executingNodeData);

                // Force continuous rendering when physics is active
                if (this.links_render_mode === DROOPY_LINK) {
                    this.dirty_bgcanvas = true;
                    setTimeout(() => {
                        this.setDirty(false, true);
                    }, 16); // ~60fps
                }
            }

            // Call original draw method
            const result = originalDrawFrameCanvas.apply(this, arguments);
            
            // Note: Dragging links are now handled by intercepting renderLink calls below
            
            // Clean up dragging ropes that are no longer needed
            if (this.links_render_mode === DROOPY_LINK && this.ropePhysics && this.ropePhysics.isEnabled()) {
                const hasDraggingLinks = this.linkConnector?.isConnecting || 
                                       (this.connecting_links && this.connecting_links.length > 0);
                
                if (!hasDraggingLinks) {
                    // Remove all dragging ropes
                    for (const ropeId of this.ropePhysics.getRopeIds()) {
                        if (ropeId.startsWith("_dragging_")) {
                            this.ropePhysics.removeRope(ropeId);
                        }
                    }
                }
                
                // Also remove any dragging rope that was transferred to a real link
                if (this._draggingRopeToRemove) {
                    this.ropePhysics.removeRope(this._draggingRopeToRemove);
                    delete this._draggingRopeToRemove;
                }
            }
            
            return result;
        };

        // Override drawConnections to clean up physics ropes
        LGraphCanvas.prototype.drawConnections = function(ctx) {
            if (!this.graph) return;

            // Clean up physics ropes for removed links
            if (this.links_render_mode === DROOPY_LINK && this.ropePhysics && this.ropePhysics.isEnabled()) {
                const validLinkIds = new Set();
                const links = this.graph.links;
                if (links) {
                    for (const linkId in links) {
                        if (links[linkId]) {
                            validLinkIds.add(linkId);
                        }
                    }
                }

                // Remove ropes that no longer have corresponding links
                // Extract link ID from rope ID (handles both direct links and reroute segments)
                for (const ropeId of this.ropePhysics.getRopeIds()) {
                    // Skip dragging ropes - they're managed separately
                    if (ropeId.startsWith("_dragging_")) {
                        continue;
                    }
                    
                    const linkId = ropeId.split('_')[0];
                    if (!validLinkIds.has(linkId)) {
                        this.ropePhysics.removeRope(ropeId);
                    }
                }
            }

            // Call original method
            const result = originalDrawConnections.apply(this, arguments);
            
            return result;
        };

        // Override renderLink to handle physics mode
        LGraphCanvas.prototype.renderLink = function(
            ctx,
            a,
            b,
            link,
            skip_border,
            flow,
            color,
            start_dir,
            end_dir,
            num_sublines
        ) {
            // Handle dragging links (when link is null)
            if (this.links_render_mode === DROOPY_LINK && !link && this.ropePhysics && this.ropePhysics.isEnabled()) {
                // This is a dragging link - find the corresponding dragging rope
                // We use a counter to match renderLink calls to dragging ropes
                if (!this._draggingRenderCounter) this._draggingRenderCounter = 0;
                const tempRopeId = "_dragging_" + this._draggingRenderCounter;
                this._draggingRenderCounter++;
                
                // The rope should already exist from the draw method
                let rope = this.ropePhysics.getRope(tempRopeId);
                if (!rope) {
                    // Create it if it doesn't exist (fallback)
                    this.ropePhysics.createRope(tempRopeId, a, b);
                    rope = this.ropePhysics.getRope(tempRopeId);
                    if (rope) {
                        rope.isDragging = true; // Mark as dragging rope
                    }
                }
                
                const ropePoints = rope?.getPoints();
                if (ropePoints && ropePoints.length > 2) {
                    // Use the provided color or default to white for dragging
                    const draggingColor = color || "#FFF";
                    // Create a fake link object with _pos for litegraph compatibility
                    const fakeLink = { _pos: [0, 0] };
                    this._renderPhysicsRope(ctx, ropePoints, fakeLink, skip_border, flow, draggingColor, tempRopeId);
                }
                
                // Reset counter after all render calls complete
                if (this._draggingRenderCounter >= (this.linkConnector?.renderLinks?.length || 1)) {
                    this._draggingRenderCounter = 0;
                }
                
                return;
            }
            
            // Handle regular links with physics
            if (this.links_render_mode === DROOPY_LINK && link && this.ropePhysics && this.ropePhysics.isEnabled()) {
                // Create a unique segment ID based on the link and what it connects
                const linkId = link.id.toString();
                let segmentId;
                
                // Check if we have access to the graph to determine segment type
                if (this.graph) {
                    const sourceNode = this.graph.getNodeById(link.origin_id);
                    const targetNode = this.graph.getNodeById(link.target_id);
                    
                    if (sourceNode && targetNode) {
                        const sourcePos = sourceNode.getOutputPos(link.origin_slot);
                        const targetPos = targetNode.getInputPos(link.target_slot);
                        
                        // Determine segment type based on endpoints
                        const startIsSource = Math.abs(a[0] - sourcePos[0]) < 2 && Math.abs(a[1] - sourcePos[1]) < 2;
                        const endIsTarget = Math.abs(b[0] - targetPos[0]) < 2 && Math.abs(b[1] - targetPos[1]) < 2;
                        
                        if (startIsSource && endIsTarget) {
                            // Direct link with no reroutes
                            segmentId = linkId;
                        } else if (startIsSource) {
                            // Segment from source to first reroute
                            segmentId = `${linkId}_from_source`;
                        } else if (endIsTarget) {
                            // Segment from last reroute to target
                            segmentId = `${linkId}_to_target`;
                        } else {
                            // Middle segment between reroutes
                            // Use rounded positions to create a semi-stable ID
                            // This will change if reroutes move significantly, but that's acceptable
                            // as it represents a topology change
                            const startX = Math.round(a[0]/20)*20;
                            const startY = Math.round(a[1]/20)*20;
                            const endX = Math.round(b[0]/20)*20;
                            const endY = Math.round(b[1]/20)*20;
                            segmentId = linkId + '_mid_' + startX + '_' + startY + '_' + endX + '_' + endY;
                        }
                    } else {
                        // Fallback if nodes not found
                        segmentId = linkId;
                    }
                } else {
                    // Fallback if graph not available
                    segmentId = linkId;
                }
                
                let rope = this.ropePhysics.getRope(segmentId);

                // Get node rectangles for the link endpoints
                let startNodeRect = null;
                let endNodeRect = null;
                
                if (this.graph) {
                    const sourceNode = this.graph.getNodeById(link.origin_id);
                    const targetNode = this.graph.getNodeById(link.target_id);
                    
                    if (sourceNode && sourceNode.pos && sourceNode.size) {
                        const titleHeight = LiteGraph.NODE_TITLE_HEIGHT || 30;
                        const isCollapsed = sourceNode.flags && sourceNode.flags.collapsed;
                        startNodeRect = {
                            x: sourceNode.pos[0],
                            y: sourceNode.pos[1] - titleHeight,
                            width: isCollapsed ? (sourceNode._collapsed_width || LiteGraph.NODE_COLLAPSED_WIDTH || 80) : sourceNode.size[0],
                            height: isCollapsed ? titleHeight : (sourceNode.size[1] + titleHeight)
                        };
                    }
                    
                    if (targetNode && targetNode.pos && targetNode.size) {
                        const titleHeight = LiteGraph.NODE_TITLE_HEIGHT || 30;
                        const isCollapsed = targetNode.flags && targetNode.flags.collapsed;
                        endNodeRect = {
                            x: targetNode.pos[0],
                            y: targetNode.pos[1] - titleHeight,
                            width: isCollapsed ? (targetNode._collapsed_width || LiteGraph.NODE_COLLAPSED_WIDTH || 80) : targetNode.size[0],
                            height: isCollapsed ? titleHeight : (targetNode.size[1] + titleHeight)
                        };
                    }
                }
                
                if (rope) {
                    // Update anchor points
                    rope.updateAnchors(a, b, startNodeRect, endNodeRect);
                } else {
                    // Create new rope for this segment
                    this.ropePhysics.createRope(segmentId, a, b, startNodeRect, endNodeRect);
                    rope = this.ropePhysics.getRope(segmentId);
                    
                    // Check if there's a dragging rope we can copy state from
                    if (rope && this.ropePhysics) {
                        // Look for a dragging rope that might have just been placed
                        for (const ropeId of this.ropePhysics.getRopeIds()) {
                            if (ropeId.startsWith("_dragging_")) {
                                const draggingRope = this.ropePhysics.getRope(ropeId);
                                if (draggingRope) {
                                    // Try to copy the state
                                    rope.copyStateFrom(draggingRope);
                                    // Mark dragging rope for removal
                                    this._draggingRopeToRemove = ropeId;
                                    break;
                                }
                            }
                        }
                    }
                }

                const ropePoints = this.ropePhysics.getRope(segmentId)?.getPoints();
                if (ropePoints && ropePoints.length > 2) {
                    this._renderPhysicsRope(ctx, ropePoints, link, skip_border, flow, color, segmentId);
                }
                return;
            }

            // Fall back to original rendering for non-physics modes
            return originalRenderLink.apply(this, arguments);
        };
        
        
        // Helper method to render physics rope
        LGraphCanvas.prototype._renderPhysicsRope = function(ctx, ropePoints, link, skip_border, flow, color, ropeId) {
            // Get the rope to check execution state
            const rope = this.ropePhysics?.getRope(ropeId);
            // Calculate and store the center position for LiteGraph's click detection
            const midIdx = Math.floor(ropePoints.length / 2);
            if (link && link._pos && ropePoints[midIdx]) {
                link._pos[0] = ropePoints[midIdx][0];
                link._pos[1] = ropePoints[midIdx][1];
            }
            
            // Add to rendered paths so click detection works (only if link exists)
            if (link) {
                this.renderedPaths.add(link);
            }
            
            // Determine link color using the same logic as the original renderLink
            let linkColor = color;
            if (!linkColor) {
                if (link && this.highlighted_links && this.highlighted_links[link.id]) {
                    linkColor = "#FFF";
                } else if (link && link.color) {
                    linkColor = link.color;
                } else if (link && link.type && LGraphCanvas.link_type_colors && LGraphCanvas.link_type_colors[link.type]) {
                    linkColor = LGraphCanvas.link_type_colors[link.type];
                } else {
                    linkColor = this.default_link_color || "#9A9";
                }
            }
            
            // Get execution effect settings
            const getSettingValue = (id, defaultValue) => {
                return app.extensionManager?.setting?.get?.(id) ?? defaultValue;
            };
            const executionEffect = getSettingValue('DroopyNoodles.ExecutionEffect', 0);
            const effectStrength = getSettingValue('DroopyNoodles.ExecutionEffectStrength', 1.0);
            
            // Determine line width - may be modified for thickness wave
            let baseLineWidth = (link && link.width) || LiteGraph.LINK_WIDTH;
            let lineWidths = null; // Array of widths for thickness wave
            
            // No thickness wave effect anymore
            
            // Set up rendering context
            ctx.lineWidth = baseLineWidth;
            ctx.fillStyle = null;
            
            // Apply special effects for execution
            if (rope?.isExecuting && executionEffect > 0) {
                ctx.save();
                
                switch (executionEffect) {
                    case 2: // Pulse glow
                        const glowIntensity = 0.5 + 0.5 * Math.sin(rope.executionWaveTime * 3);
                        ctx.shadowColor = linkColor;
                        ctx.shadowBlur = (10 + glowIntensity * 20) * effectStrength;
                        ctx.shadowOffsetX = 0;
                        ctx.shadowOffsetY = 0;
                        break;
                        
                    case 3: // Electric arc with blur/glow
                        // Add glow effect
                        ctx.shadowColor = linkColor;
                        ctx.shadowBlur = 27 * effectStrength;
                        ctx.shadowOffsetX = 0;
                        ctx.shadowOffsetY = 0;
                        
                        // This will be drawn as additional lines
                        ctx.globalAlpha = 0.7;
                        const arcTime = rope.executionWaveTime * 5 * 1.8;
                        for (let arc = 0; arc < 2; arc++) {
                            ctx.strokeStyle = arc === 0 ? '#fff' : linkColor;
                            ctx.lineWidth = arc === 0 ? 1 : 2;
                            ctx.beginPath();
                            
                            for (let i = 0; i < ropePoints.length; i++) {
                                const point = ropePoints[i];
                                // Reverse the sin wave direction by negating the time
                                const jitter = Math.sin(-arcTime + i * 0.7 + arc * Math.PI) * effectStrength * 2 * 1.8;
                                const jitterY = Math.cos(-arcTime * 1.3 + i * 0.5) * effectStrength * 1.5 * 1.8;
                                
                                if (i === 0) {
                                    ctx.moveTo(point[0] + jitter, point[1] + jitterY);
                                } else {
                                    ctx.lineTo(point[0] + jitter, point[1] + jitterY);
                                }
                            }
                            
                            ctx.stroke();
                        }
                        ctx.globalAlpha = 1;
                        break;
                }
            }
            
            // Apply physics-based effects to rope points during rendering
            let modifiedPoints = ropePoints;
            if (rope?.isExecuting && executionEffect === 1) { // Continuous Wave
                modifiedPoints = [...ropePoints]; // Clone the array
                const strength = rope.executionEffectStrength || 1.0;
                const waveTime = (rope.executionWaveTime || 0) * 0.2;
                
                // Skip first and last points (anchors)
                for (let i = 1; i < modifiedPoints.length - 1; i++) {
                    let offsetY = 0;
                    
                    // Continuous wave
                    const wavePos = (waveTime % 1.0) * modifiedPoints.length;
                    const distance2 = Math.abs(i - wavePos);
                    if (distance2 < 2) {
                        const waveMagnitude = (1 - distance2 / 2) * strength * 8;
                        offsetY = -waveMagnitude;
                    }
                    // Second wave at different phase
                    const wavePos2 = ((waveTime + 0.5) % 1.0) * modifiedPoints.length;
                    const distance3 = Math.abs(i - wavePos2);
                    if (distance3 < 2) {
                        const waveMagnitude2 = (1 - distance3 / 2) * strength * 6;
                        offsetY -= waveMagnitude2;
                    }
                    
                    modifiedPoints[i] = [
                        modifiedPoints[i][0],
                        modifiedPoints[i][1] + offsetY
                    ];
                }
            }
            
            // Store the path for potential border rendering
            ctx.beginPath();

            // Draw smooth curve through physics points
            ctx.moveTo(modifiedPoints[0][0], modifiedPoints[0][1]);

            // Use quadratic curves for smoother rope
            if (lineWidths) {
                // Variable width rendering for thickness wave - draw as multiple overlapping passes
                // This creates a smooth thickness variation
                const passes = 5;
                for (let pass = 0; pass < passes; pass++) {
                    ctx.beginPath();
                    ctx.moveTo(modifiedPoints[0][0], modifiedPoints[0][1]);
                    
                    // Calculate width multiplier for this pass
                    const passRatio = pass / (passes - 1);
                    const widthScale = 0.3 + passRatio * 0.7; // From 30% to 100% width
                    
                    // Draw the entire rope for this pass
                    for (let j = 1; j < modifiedPoints.length - 1; j++) {
                        const xc = (modifiedPoints[j][0] + modifiedPoints[j + 1][0]) / 2;
                        const yc = (modifiedPoints[j][1] + modifiedPoints[j + 1][1]) / 2;
                        ctx.quadraticCurveTo(
                            modifiedPoints[j][0],
                            modifiedPoints[j][1],
                            xc,
                            yc
                        );
                    }
                    
                    // Last segment
                    const lastIdx = modifiedPoints.length - 1;
                    ctx.lineTo(modifiedPoints[lastIdx][0], modifiedPoints[lastIdx][1]);
                    
                    // Set opacity based on pass
                    ctx.globalAlpha = 0.2 + passRatio * 0.8;
                    
                    // Calculate average width for this section based on the wave position
                    const progress = rope.executionProgress || 0;
                    const waveCenter = progress * (ropePoints.length - 1);
                    let maxWidth = baseLineWidth;
                    
                    // Find the maximum width in the wave area
                    for (let i = 0; i < lineWidths.length; i++) {
                        const distance = Math.abs(i - waveCenter);
                        if (distance < 5) {
                            maxWidth = Math.max(maxWidth, lineWidths[i] * widthScale);
                        }
                    }
                    
                    ctx.lineWidth = maxWidth;
                    ctx.strokeStyle = linkColor;
                    ctx.stroke();
                }
                
                ctx.globalAlpha = 1.0;
                
                // Skip the normal drawing since we did variable width
                if (rope?.isExecuting && executionEffect > 0) {
                    ctx.restore();
                }
                return;
            } else {
                // Normal uniform width
                for (let j = 1; j < modifiedPoints.length - 1; j++) {
                    const xc = (modifiedPoints[j][0] + modifiedPoints[j + 1][0]) / 2;
                    const yc = (modifiedPoints[j][1] + modifiedPoints[j + 1][1]) / 2;
                    ctx.quadraticCurveTo(
                        modifiedPoints[j][0],
                        modifiedPoints[j][1],
                        xc,
                        yc
                    );
                }
            }

            // Last segment - use the last rope point
            const lastIdx = modifiedPoints.length - 1;
            ctx.lineTo(modifiedPoints[lastIdx][0], modifiedPoints[lastIdx][1]);

            // Draw border if enabled
            if (this.render_connections_border && !skip_border) {
                ctx.strokeStyle = "rgba(0,0,0,0.5)";
                ctx.lineWidth = ((link && link.width) || LiteGraph.LINK_WIDTH) + 4;
                ctx.stroke();
                
                // Draw the actual link on top
                ctx.strokeStyle = linkColor;
                ctx.lineWidth = (link && link.width) || LiteGraph.LINK_WIDTH;
                ctx.stroke();
            } else {
                // Just draw the link without border
                ctx.strokeStyle = linkColor;
                ctx.stroke();
            }
            
            // Restore context if we applied effects
            if (rope?.isExecuting && executionEffect > 0) {
                ctx.restore();
            }

            // Draw flow animation if enabled
            if (flow) {
                ctx.fillStyle = linkColor;
                const flowPos = (LiteGraph.getTime() * 0.001 * Math.sign(flow)) % 1;
                const pointIndex = Math.floor(flowPos * (modifiedPoints.length - 1));
                if (pointIndex < modifiedPoints.length) {
                    const point = modifiedPoints[pointIndex];
                    ctx.beginPath();
                    ctx.arc(point[0], point[1], 5, 0, 2 * Math.PI);
                    ctx.fill();
                }
            }

            // Debug mode visualizations
            if (this.ropeDebugMode && ropeId) {
                const rope = this.ropePhysics.getRope(ropeId);
                if (rope) {
                    const mousePos = this.graph_mouse;
                    const proximityThreshold = 30; // pixels
                    
                    ctx.save();
                    ctx.globalAlpha = 0.6;
                    
                    // Always draw segments in debug mode
                    for (let i = 0; i < ropePoints.length - 1; i++) {
                        ctx.strokeStyle = i % 2 === 0 ? '#00ff00' : '#ff00ff';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.moveTo(ropePoints[i][0], ropePoints[i][1]);
                        ctx.lineTo(ropePoints[i + 1][0], ropePoints[i + 1][1]);
                        ctx.stroke();
                    }
                    
                    // Always draw particles in debug mode
                    for (let i = 0; i < ropePoints.length; i++) {
                        const point = ropePoints[i];
                        
                        // Color based on particle type
                        if (i === 0 || i === ropePoints.length - 1) {
                            ctx.fillStyle = '#ff0000'; // Red for anchors
                        } else {
                            ctx.fillStyle = '#00ffff'; // Cyan for regular particles
                        }
                        
                        ctx.beginPath();
                        ctx.arc(point[0], point[1], 3, 0, 2 * Math.PI);
                        ctx.fill();
                        
                        // Only draw particle index text if mouse is near this particle
                        if (mousePos) {
                            const dist = Math.sqrt((mousePos[0] - point[0]) * (mousePos[0] - point[0]) + 
                                                 (mousePos[1] - point[1]) * (mousePos[1] - point[1]));
                            if (dist < proximityThreshold) {
                                ctx.fillStyle = '#ffffff';
                                ctx.font = '10px monospace';
                                ctx.fillText(i.toString(), point[0] + 5, point[1] - 5);
                            }
                        }
                    }
                    
                    // Draw constraint rest lengths only for segments near mouse
                    if (mousePos) {
                        ctx.fillStyle = '#ffff00';
                        ctx.font = '10px monospace';
                        for (let i = 0; i < ropePoints.length - 1; i++) {
                            const p1 = ropePoints[i];
                            const p2 = ropePoints[i + 1];
                            
                            // Calculate distance from mouse to line segment
                            const dx = p2[0] - p1[0];
                            const dy = p2[1] - p1[1];
                            const lengthSquared = dx * dx + dy * dy;
                            
                            if (lengthSquared > 0) {
                                const t = Math.max(0, Math.min(1, ((mousePos[0] - p1[0]) * dx + (mousePos[1] - p1[1]) * dy) / lengthSquared));
                                const projX = p1[0] + t * dx;
                                const projY = p1[1] + t * dy;
                                const distance = Math.sqrt((mousePos[0] - projX) * (mousePos[0] - projX) + (mousePos[1] - projY) * (mousePos[1] - projY));
                                
                                // Only draw text if mouse is near this segment
                                if (distance < proximityThreshold) {
                                    const midX = (p1[0] + p2[0]) / 2;
                                    const midY = (p1[1] + p2[1]) / 2;
                                    const length = Math.sqrt(dx * dx + dy * dy);
                                    ctx.fillText(length.toFixed(1), midX, midY);
                                }
                            }
                        }
                    }
                    
                    ctx.restore();
                }
            }
            
            // Draw link marker in the middle (always show dot in physics mode)
            const markerPos = ropePoints[midIdx];
            
            ctx.fillStyle = linkColor;
            ctx.beginPath();
            
            // Always draw a circle dot for physics links
            ctx.arc(markerPos[0], markerPos[1], 4, 0, 2 * Math.PI);
            ctx.fill();
            
            // Additionally draw the marker shape if configured
            if (this.link_marker_shape && this.link_marker_shape !== "None" && this.link_marker_shape !== "Circle") {
                ctx.beginPath();
                
                if (this.link_marker_shape === "Arrow" && midIdx > 0 && midIdx < ropePoints.length - 1) {
                    // Calculate angle from surrounding points
                    const angle = Math.atan2(
                        ropePoints[midIdx + 1][1] - ropePoints[midIdx - 1][1],
                        ropePoints[midIdx + 1][0] - ropePoints[midIdx - 1][0]
                    );
                    
                    // Draw arrow
                    const size = 5;
                    ctx.save();
                    ctx.translate(markerPos[0], markerPos[1]);
                    ctx.rotate(angle);
                    ctx.moveTo(-size, -size);
                    ctx.lineTo(size, 0);
                    ctx.lineTo(-size, size);
                    ctx.closePath();
                    ctx.restore();
                }
                
                ctx.fill();
            }
        };


        // Override processMouseMove to trigger redraws in debug mode
        if (originalProcessMouseMove) {
            LGraphCanvas.prototype.processMouseMove = function(e) {
                const result = originalProcessMouseMove.apply(this, arguments);
                
                // If in physics debug mode, mark canvas dirty to update debug visuals
                if (this.links_render_mode === DROOPY_LINK && this.ropeDebugMode) {
                    this.setDirty(false, true);
                }
                
                return result;
            };
        }

        // Patch the toggle link visibility to handle Physics mode
        const originalToggle = app.canvas.toggleLinkVisibility;
        if (originalToggle) {
            app.canvas.toggleLinkVisibility = function() {
                // If we're in Physics mode and toggling to hidden, remember it
                if (this.links_render_mode === DROOPY_LINK) {
                    this._last_link_render_mode = DROOPY_LINK;
                }
                return originalToggle.apply(this, arguments);
            };
        }

        // Override getCanvasMenuOptions to add Physics option to context menu
        const originalGetCanvasMenuOptions = LGraphCanvas.prototype.getCanvasMenuOptions;
        LGraphCanvas.prototype.getCanvasMenuOptions = function() {
            const options = originalGetCanvasMenuOptions.apply(this, arguments);
            
            // Find the Links submenu
            const linksMenu = options.find(opt => opt.content === "Links");
            if (linksMenu && linksMenu.submenu) {
                // Find the render mode submenu
                const renderModeMenu = linksMenu.submenu.find(opt => opt.content === "Render mode");
                if (renderModeMenu && renderModeMenu.submenu) {
                    // Add Physics option if not already present
                    const hasPhysics = renderModeMenu.submenu.some(opt => opt.content === "Physics");
                    if (!hasPhysics) {
                        renderModeMenu.submenu.push({
                            content: "Droopy",
                            callback: () => {
                                this.links_render_mode = DROOPY_LINK;
                                this.setDirty(false, true);
                            }
                        });
                    }
                }
            }
            
            return options;
        };
    }
});
