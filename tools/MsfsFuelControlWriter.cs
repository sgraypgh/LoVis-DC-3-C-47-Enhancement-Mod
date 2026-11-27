using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

namespace Lovis
{
    public sealed class MsfsFuelControlWriter : IDisposable
    {
        private readonly Dictionary<uint, string> operations = new Dictionary<uint, string>();
        private IntPtr connection;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibraryW(string path);
        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_Open(out IntPtr handle, string name, IntPtr window,
            uint message, IntPtr signal, uint config);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_Close(IntPtr handle);
        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_AddToDataDefinition(IntPtr handle, uint definition,
            string name, string units, uint type, float epsilon, uint datum);
        [DllImport("SimConnect.dll", CharSet = CharSet.Ansi)]
        private static extern int SimConnect_MapClientEventToSimEvent(IntPtr handle, uint id, string name);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_SetDataOnSimObject(IntPtr handle, uint definition,
            uint objectId, uint flags, uint arrayCount, uint unitSize, ref double data);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_TransmitClientEvent(IntPtr handle, uint objectId,
            uint id, uint data, uint group, uint flags);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetLastSentPacketID(IntPtr handle, out uint packet);
        [DllImport("SimConnect.dll")]
        private static extern int SimConnect_GetNextDispatch(IntPtr handle, out IntPtr data, out uint size);

        private static void Check(int result, string operation)
        {
            if (result < 0)
                throw new InvalidOperationException(operation + " failed: HRESULT 0x" +
                    result.ToString("X8"), Marshal.GetExceptionForHR(result));
        }

        private void Track(int result, string operation)
        {
            Check(result, operation);
            uint packet;
            Check(SimConnect_GetLastSentPacketID(connection, out packet), "Track SimConnect request");
            operations[packet] = operation;
        }

        public MsfsFuelControlWriter(string libraryPath)
        {
            if (IntPtr.Size != 8)
                throw new PlatformNotSupportedException("Use 64-bit PowerShell.");
            if (!File.Exists(libraryPath))
                throw new FileNotFoundException("SimConnect client DLL not found.", libraryPath);
            if (LoadLibraryW(Path.GetFullPath(libraryPath)) == IntPtr.Zero)
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Cannot load SimConnect.");
            Check(SimConnect_Open(out connection, "LoVis fuel-only control test",
                IntPtr.Zero, 0, IntPtr.Zero, 0), "Connect to MSFS");
            try
            {
                Track(SimConnect_AddToDataDefinition(connection, 1,
                    "L:DUCKWORKS_SWITCH_BATCART_Position", "number", 4, 0, uint.MaxValue),
                    "Define CART selector");
                Track(SimConnect_AddToDataDefinition(connection, 2,
                    "L:LeftFuelSelector", "number", 4, 0, uint.MaxValue),
                    "Define left fuel selector");
                Track(SimConnect_AddToDataDefinition(connection, 3,
                    "L:RightFuelSelector", "number", 4, 0, uint.MaxValue),
                    "Define right fuel selector");
                Track(SimConnect_AddToDataDefinition(connection, 4,
                    "FUEL TANK CENTER2 QUANTITY", "gallons", 4, 0, uint.MaxValue),
                    "Define right auxiliary fuel quantity");
                Track(SimConnect_MapClientEventToSimEvent(connection, 10, "FUEL_SELECTOR_SET"),
                    "Map left fuel selector");
                Track(SimConnect_MapClientEventToSimEvent(connection, 11, "FUEL_SELECTOR_2_SET"),
                    "Map right fuel selector");
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        private void SetValue(uint definition, double value, string operation)
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsFuelControlWriter");
            Track(SimConnect_SetDataOnSimObject(connection, definition, 0, 0, 1,
                sizeof(double), ref value), operation);
        }

        public void SetCart(bool on)
        {
            SetValue(1, on ? 0 : 1, on ? "Select CART on" : "Select CART off");
        }

        public void SetRightAuxFuelGallons(double gallons)
        {
            if (double.IsNaN(gallons) || double.IsInfinity(gallons) || gallons < 0 || gallons > 200)
                throw new ArgumentOutOfRangeException("gallons");
            SetValue(4, gallons, "Set right auxiliary fuel quantity");
        }

        public void SetFuelSelector(int engine, int position)
        {
            if (engine != 1 && engine != 2)
                throw new ArgumentOutOfRangeException("engine");

            uint eventValue;
            switch (position)
            {
                case 0: eventValue = 0; break;
                case 1: eventValue = 6; break;
                case 2: eventValue = 19; break;
                case 3: eventValue = 20; break;
                case 4: eventValue = 7; break;
                default: throw new ArgumentOutOfRangeException("position");
            }

            uint definition = engine == 1 ? 2u : 3u;
            uint eventId = engine == 1 ? 10u : 11u;
            SetValue(definition, position, "Set cockpit fuel selector " + engine);
            Track(SimConnect_TransmitClientEvent(connection, 0, eventId, eventValue, 1, 0x10),
                "Route engine " + engine + " fuel selector");
        }

        public void CheckMessages()
        {
            if (connection == IntPtr.Zero)
                throw new ObjectDisposedException("MsfsFuelControlWriter");
            while (true)
            {
                IntPtr data;
                uint size;
                int result = SimConnect_GetNextDispatch(connection, out data, out size);
                if (result == unchecked((int)0x80004005))
                    return;
                Check(result, "Receive SimConnect response");
                if (size < 12)
                    throw new InvalidDataException("Truncated SimConnect message.");
                int type = Marshal.ReadInt32(data, 8);
                if (type == 0)
                    return;
                if (type == 3)
                    throw new IOException("MSFS disconnected during the fuel test.");
                if (type == 1)
                {
                    if (size < 24)
                        throw new InvalidDataException("Truncated SimConnect exception.");
                    uint packet = unchecked((uint)Marshal.ReadInt32(data, 16));
                    string operation;
                    if (!operations.TryGetValue(packet, out operation))
                        operation = "unknown request " + packet;
                    throw new InvalidOperationException("SimConnect exception " +
                        Marshal.ReadInt32(data, 12) + " during " + operation +
                        " (parameter index " + Marshal.ReadInt32(data, 20) + ").");
                }
            }
        }

        public void Dispose()
        {
            if (connection != IntPtr.Zero)
            {
                IntPtr handle = connection;
                connection = IntPtr.Zero;
                Check(SimConnect_Close(handle), "Close SimConnect");
            }
        }
    }
}
